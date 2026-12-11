"""The 0/1/2 relevance judge: one rubric prompt per batch of pages, validated and retried."""

import asyncio
from pathlib import Path
from typing import Any, Protocol

import aiohttp

from crawlviz.benchmark.label import EXCERPT_CHARS, MODEL, PROVIDER, answer_labels
from crawlviz.llm import LlmContext

RUBRIC = Path(__file__).with_name("rubric.md")
MAX_ATTEMPTS = 4
BACKOFF_SECONDS = 20
RETRYABLE_STATUSES = (429, 500, 502, 503)
VALID_LABELS = (0, 1, 2)

PROMPT = """You label web pages for a topical crawler benchmark, using this rubric.

{rubric}

Pages (title: first {n} characters):
{pages}

Answer with JSON only: {{"labels": {{"1": 0, "2": 1, ...}}}} \
with one integer 0, 1 or 2 per page number."""


class NoUsableAnswerError(RuntimeError):
    """Every attempt left at least one page without a 0, 1 or 2 label."""


class LlmSender(Protocol):
    async def send(self, context: LlmContext) -> dict[str, Any]: ...  # Any: provider JSON


def rubric_body() -> str:
    text = RUBRIC.read_text()
    return text[text.index("Target:") : text.index("## Judge output")].strip()


def retry_note(attempt: int) -> str:
    # A bad answer is cached under its prompt; a retry must change the prompt to reach the model.
    return f"\n(Attempt {attempt + 1}: answer every page number.)" if attempt else ""


def as_grade(value: object) -> int | None:
    """The grade a JSON value stands for, or None when it is not the integer 0, 1 or 2.

    `bool` is a subclass of `int`, so an `isinstance` check would accept `true` as grade 1
    and a binary "yes" could never become 2. Only an exact `int` is a grade.
    """
    if type(value) is int and value in VALID_LABELS:
        return value
    return None


async def judge(llm: LlmSender, rows: list[dict[str, str]]) -> dict[str, int]:
    """Label each row 0, 1 or 2; retry with a changed prompt until every page has an answer."""
    pages = "\n".join(
        f"{i}. {r['title']}: {r['excerpt'][:EXCERPT_CHARS]}" for i, r in enumerate(rows, 1)
    )
    prompt = PROMPT.format(rubric=rubric_body(), n=EXCERPT_CHARS, pages=pages)
    for attempt in range(MAX_ATTEMPTS):
        try:
            result = await llm.send(LlmContext(PROVIDER, MODEL, prompt + retry_note(attempt)))
        except aiohttp.ClientResponseError as e:
            if e.status not in RETRYABLE_STATUSES:
                raise
            result = {}
        labels = answer_labels(result)
        grades = {r["id"]: as_grade(labels.get(str(i))) for i, r in enumerate(rows, 1)}
        if all(grade is not None for grade in grades.values()):
            return {row_id: grade for row_id, grade in grades.items() if grade is not None}
        await asyncio.sleep(BACKOFF_SECONDS * (attempt + 1))
    raise NoUsableAnswerError("no usable answer")
