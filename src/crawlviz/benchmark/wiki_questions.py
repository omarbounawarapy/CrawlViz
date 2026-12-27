"""Ranking questions: one page of the offline Wikipedia, its links, and how far each really is.

A question asks a method to put the links of one page in order. The answer is known, because the
graph says how many links are left from each of them to the topic. Questions are drawn once and
saved, so that every method, and every later repeat, gets the same ones.
"""

import json
from collections.abc import Iterable, Iterator
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from crawlviz.benchmark.graph import BASE_URL
from crawlviz.benchmark.wiki_dump import NO_ARTICLE
from crawlviz.benchmark.wiki_site import WikiSite
from crawlviz.extract import LinkExtractor
from crawlviz.nlp import NlpConfig
from crawlviz.shared import Domain, Link, Node, document_text

# A page with more links than this asks about a random draw of them: one LLM call's worth.
MOST_LINKS = 30
FEWEST_LINKS = 5
# How much of the page a method may read, as text.
PAGE_TEXT_CHARS = 4000


@dataclass(frozen=True)
class LinkOption:
    url: str
    anchor: str
    context: str
    steps: int  # links left to follow from there to the topic; UNREACHABLE for no route


@dataclass(frozen=True)
class RankingQuestion:
    topic: str
    page: str  # the page's title
    page_url: str
    page_text: str
    steps: int  # links left to follow from the page itself
    options: list[LinkOption]


def ask_about(
    site: WikiSite, article: int, steps: np.ndarray, rng: np.random.Generator
) -> RankingQuestion | None:
    """The question about one page, None when its links leave nothing to choose."""
    url = f"{BASE_URL}/{site.name(article)}"
    node = Node(0, url=url, domain=Domain("frozen", BASE_URL, ".//a"))
    html = site.page(article)
    first_mentions: dict[str, Link] = {}
    for link in LinkExtractor.extract_links(html, node, NlpConfig().link_context_length):
        first_mentions.setdefault(link.url, link)
    links = list(first_mentions.values())
    if len(links) > MOST_LINKS:
        links = [links[i] for i in sorted(rng.choice(len(links), MOST_LINKS, replace=False))]
    options = []
    for link in links:
        target = site.article(link.url.removeprefix(f"{BASE_URL}/"))
        if target != NO_ARTICLE:
            option = LinkOption(link.url, link.anchor or "", link.context or "", int(steps[target]))
            options.append(option)
    if len(options) < FEWEST_LINKS or len({option.steps for option in options}) == 1:
        return None
    text = document_text(html)[:PAGE_TEXT_CHARS]
    title = site.graph.title(article)
    return RankingQuestion(site.topic, title, url, text, int(steps[article]), options)


def draw_questions(
    site: WikiSite, steps: np.ndarray, distance: int, count: int, rng: np.random.Generator
) -> list[RankingQuestion]:
    """Up to ``count`` questions about random pages that are ``distance`` links from the topic."""
    questions: list[RankingQuestion] = []
    for article in rng.permutation(np.flatnonzero(steps == distance)):
        if len(questions) == count:
            break
        if site.graph.is_disambiguation(int(article)):
            continue
        question = ask_about(site, int(article), steps, rng)
        if question is not None:
            questions.append(question)
    return questions


def save_questions(path: Path, questions: Iterable[RankingQuestion]) -> None:
    lines = (json.dumps(asdict(question), ensure_ascii=False) for question in questions)
    path.write_text("".join(f"{line}\n" for line in lines), encoding="utf-8")


def load_questions(path: Path) -> Iterator[RankingQuestion]:
    with path.open(encoding="utf-8") as lines:
        for line in lines:
            fields = json.loads(line)
            options = [LinkOption(**option) for option in fields.pop("options")]
            yield RankingQuestion(**fields, options=options)
