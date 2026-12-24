"""Extraction fields proposed by an LLM from sample pages, each tried on those pages.

The model only sees outlines (`page_outline`), so its selectors are guesses until they run. Every
field is checked with the extractor a crawl uses; the ones that fail go back to the model once, and
those that still fail are reported, not offered.
"""

import asyncio
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal, Protocol

from lxml import etree
from lxml.html import HtmlElement
from pydantic import BaseModel, Field, ValidationError

from crawlviz.llm import LlmContext, PromptRegistry, describe_validation_error, render_messages
from crawlviz.shared import parse_html

from .item_extractor import FieldExtractor
from .page_outline import outline_page

PROMPT_ID = "extraction_proposal"
OUTLINE_CHARS = 24_000  # for all the sample pages together, about 8,000 tokens
ATTEMPTS = 2  # the first answer, and one that puts its problems right
MAX_FIELDS = 20
MAX_SAMPLES = 3
SAMPLE_CHARS = 160
MAX_SELECTOR_CHARS = 300
DEFAULT_WISH = "whatever a reader would want to keep from such a page"
NOTHING_TO_CORRECT = "none"
# A search of the whole page inside a condition is repeated for every element it tests.
_WHOLE_PAGE_IN_CONDITION = re.compile(r"(?<!\.)//")
_CONDITION = re.compile(r"\[[^\[\]]*\]")
_QUOTED = re.compile(r"'[^']*'|\"[^\"]*\"")


class ProposedField(BaseModel):
    """One field as the model writes it."""

    name: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    selector: str = Field(min_length=1, max_length=MAX_SELECTOR_CHARS)
    type: Literal["scalar", "list"] = "scalar"
    export_type: Literal["text", "real", "int", "json"] = "text"
    description: str = Field(default="", max_length=300)


class CheckedField(ProposedField):
    """A field whose selector found something, with what it found."""

    samples: list[str]
    pages_matched: int


class LeftOutField(BaseModel):
    """A proposed field that did not work, and why."""

    name: str
    reason: str


class ExtractionProposal(BaseModel):
    fields: list[CheckedField]
    left_out: list[LeftOutField]
    pages: list[str]
    input_tokens: int
    output_tokens: int


class PromptSender(Protocol):
    async def send(self, context: LlmContext) -> dict[str, Any]: ...  # Any: provider JSON


def _refusal(selector: str) -> str | None:
    """Why a selector is not run at all: a page could steer the model to a very slow one."""
    path = _QUOTED.sub("''", selector)
    while conditions := _CONDITION.findall(path):
        if any(_WHOLE_PAGE_IN_CONDITION.search(condition) for condition in conditions):
            return "the selector searches the whole page inside a condition"
        path = _CONDITION.sub("", path)
    return None


def _is_number(value: str, export_type: str) -> bool:
    try:
        int(value) if export_type == "int" else float(value)
    except ValueError:
        return False
    return True


def _try_field(field: ProposedField, pages: Sequence[HtmlElement]) -> CheckedField | str:
    """The field with what it finds on the pages, or what is wrong with it."""
    refusal = _refusal(field.selector)
    if refusal:
        return refusal
    spec = {"selector": field.selector, "type": "list"}
    try:
        found = [[v for v in FieldExtractor.extract(p, spec) if v.strip()] for p in pages]
    except etree.XPathError:
        return "the selector is not a valid XPath 1.0 expression"
    values = [value.strip() for on_page in found for value in on_page]
    if not values:
        return "the selector found no text on the sample pages"
    export_type = field.export_type
    if export_type in ("int", "real") and not all(_is_number(v, export_type) for v in values):
        export_type = "text"
    return CheckedField(
        **field.model_dump(exclude={"export_type"}),
        export_type=export_type,
        samples=[" ".join(value.split())[:SAMPLE_CHARS] for value in values[:MAX_SAMPLES]],
        pages_matched=sum(bool(on_page) for on_page in found),
    )


def _check_reply(
    reply: Mapping[str, Any], pages: Sequence[HtmlElement]
) -> tuple[dict[str, CheckedField], dict[str, str]]:
    """The fields that work and, for the others, what is wrong; both by name."""
    entries = reply.get("fields")
    if not isinstance(entries, list) or not entries:
        return {}, {"(answer)": 'the answer held no "fields" list'}
    working: dict[str, CheckedField] = {}
    problems: dict[str, str] = {}
    for entry in entries[:MAX_FIELDS]:
        try:
            field = ProposedField.model_validate(entry)
        except ValidationError as error:
            name = str(entry.get("name", "?")) if isinstance(entry, dict) else "?"
            problems[name[:SAMPLE_CHARS]] = describe_validation_error(error)
            continue
        result = _try_field(field, pages)
        if isinstance(result, CheckedField):
            working[field.name] = result
        else:
            problems[field.name] = f"{result} ({field.selector})"
    return working, problems


@dataclass(frozen=True)
class FieldProposer:
    """Asks one model for the fields of a site's pages, at the cost of one or two calls."""

    llm: PromptSender
    prompts: PromptRegistry
    provider: str
    model: str

    async def propose(self, pages: Mapping[str, str], wanted: str = "") -> ExtractionProposal:
        """Fields for pages like ``pages`` (address to HTML); ``wanted`` is the user's own wish."""
        trees = {url: parse_html(html) for url, html in pages.items()}
        share = OUTLINE_CHARS // len(trees)
        outlines = "\n\n".join(
            f"Page {number}: {url}\n{outline_page(tree, share)}"
            for number, (url, tree) in enumerate(trees.items(), 1)
        )
        values = {"wanted": wanted.strip() or DEFAULT_WISH, "pages": outlines}
        working: dict[str, CheckedField] = {}
        problems: dict[str, str] = {}
        input_tokens = output_tokens = 0
        feedback = NOTHING_TO_CORRECT
        for _attempt in range(ATTEMPTS):
            rendered = self.prompts.render(PROMPT_ID, {**values, "feedback": feedback})
            context = LlmContext(self.provider, self.model, render_messages(rendered.messages))
            reply = await self.llm.send(context)
            input_tokens += context.get_usage()[0]
            output_tokens += context.get_usage()[1]
            found, failed = await asyncio.to_thread(_check_reply, reply, list(trees.values()))
            working |= {name: field for name, field in found.items() if name not in working}
            problems = {name: why for name, why in failed.items() if name not in working}
            if not problems:
                break
            feedback = "\n".join(f"- {name}: {why}" for name, why in problems.items())
        return ExtractionProposal(
            fields=list(working.values()),
            left_out=[LeftOutField(name=name, reason=why) for name, why in problems.items()],
            pages=list(trees),
            input_tokens=input_tokens,
            output_tokens=output_tokens,
        )
