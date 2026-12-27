"""Every way of choosing ranks the same waiting links, at every fetch of one crawl.

One crawl drives: it decides which pages are read, and so which links are waiting. ``replay``
goes through its pages again. Each ``Ranker`` scores the links of a page as its own crawl would,
through the real ``ScoreStage``, and its space grows from the links it asked the LLM about.
At each fetch every ranker is judged on all the links waiting then. A link a ranker threw away
is ranked last by that ranker.

The LLM judges all links of a page once, and each ranker sees the judgements of the links it
asks about. Two rankers therefore differ in what they ask and how they weigh it, never in what
the LLM happened to answer.
"""

import asyncio
import logging
from collections import defaultdict
from collections.abc import Awaitable, Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from itertools import batched, pairwise
from typing import Any

import numpy as np

from crawlviz.benchmark.claude_tunnel import TunnelError
from crawlviz.benchmark.frontier_choices import page_name
from crawlviz.benchmark.frozen_run import scoring_settings
from crawlviz.benchmark.ranking import RankingQuality, chance_quality, ranking_quality
from crawlviz.benchmark.runner import CascadeRanking
from crawlviz.config import MAX_LLM_LINKS_PER_NODE
from crawlviz.events import (
    Annotator,
    HighScoreLinksEvent,
    LinksScoredEvent,
    LowScoreLinksEvent,
    ScoringFailedEvent,
)
from crawlviz.llm import LlmOutputError
from crawlviz.priority import DEFAULT_PRIORITY_STRATEGY, PrioritizeStage, PriorityConfig
from crawlviz.scoring import ScoreStage
from crawlviz.shared import Domain, Link, Node

logger = logging.getLogger(__name__)

# Below every priority: where a ranker puts a link it threw away.
DROPPED = -1.0
# How often the LLM is asked about the same links while its answers cannot be used. A crawl
# asks again through its retry stage; here one bad answer would end the whole replay.
ATTEMPTS = 3


@dataclass(frozen=True)
class SeenPage:
    """A page as the scoring stage of the driving crawl got it."""

    number: int
    url: str
    domain: Domain
    depth: int
    content: str
    links: tuple[tuple[str, str, str], ...]  # url, anchor, context

    @classmethod
    def of(cls, node: Node) -> "SeenPage":
        links = tuple((link.url, link.anchor, link.context) for link in node.get_links())
        return cls(
            node.get_id(), node.get_url(), node.get_domain(), node.get_depth(), node.content, links
        )

    def node(self) -> Node:
        """A fresh copy, with links nobody has scored."""
        node = Node(self.number, url=self.url, domain=self.domain)
        node.depth = self.depth
        node.set_content(self.content)
        node.set_links([Link(*link) for link in self.links])
        node.update_state()
        return node


class PageLog:
    """An observer: pass it to the driving run as an extra component. It changes nothing."""

    def __init__(self) -> None:
        self.pages: dict[str, SeenPage] = {}  # pages without links are left out
        # Any: the runner hands each component its own event types.
        self.handlers: Mapping[type, Callable[[Any], Awaitable[None]]] = {
            HighScoreLinksEvent: self.put  # sent once for each page with links, even with none
        }

    async def start(self) -> None:
        pass

    async def put(self, event: HighScoreLinksEvent) -> None:
        page = SeenPage.of(event.node)
        self.pages.setdefault(page_name(page.url), page)


class PageAnswers:
    """The LLM's judgement of every link of the current page, for the rankers to ask from."""

    def __init__(self, llm: Annotator) -> None:
        self._llm = llm
        self._judged: dict[str, Link] = {}

    async def read(self, page: SeenPage) -> None:
        node = page.node()
        links = node.get_links()
        await asyncio.gather(
            *(self._ask(node, list(batch)) for batch in batched(links, MAX_LLM_LINKS_PER_NODE))
        )
        self._judged = {link.url: link for link in links}

    async def _ask(self, node: Node, links: list[Link]) -> None:
        for attempt in range(1, ATTEMPTS + 1):
            try:
                await self._llm.score_links(node, links)
                return
            except (LlmOutputError, TunnelError) as error:
                if attempt == ATTEMPTS:
                    raise
                logger.warning("Asking again about %d links of %s: %s", len(links), node, error)

    async def score_links(self, node: Node, links: list[Link]) -> list[Link]:
        for link in links:
            judged = self._judged[link.url]
            link.score = judged.score
            link.relevance_type = judged.relevance_type
            link.expansions = judged.expansions
        return links


class _Decisions:
    """Stands in for the event broker and keeps what the scoring stage decided."""

    def __init__(self) -> None:
        self.queued: list[Link] = []
        self.asked: list[Link] = []
        self.dropped: list[Link] = []

    async def emit(self, event: object) -> None:
        if isinstance(event, HighScoreLinksEvent):
            self.queued += event.links
        elif isinstance(event, LinksScoredEvent):
            self.queued += event.scored_links
            self.asked += event.scored_links
        elif isinstance(event, LowScoreLinksEvent):
            self.dropped += event.links
        elif isinstance(event, ScoringFailedEvent):
            raise RuntimeError(f"scoring failed: {event.error_type}: {event.error_message}")


class _PageScoring(ScoreStage):
    """The scoring stage, told to score one page and to say what it decided."""

    async def decide(self, node: Node) -> _Decisions:
        self.event_broker = decisions = _Decisions()
        await self._process(node, 0)
        return decisions


@dataclass(frozen=True)
class SameLinksChoice:
    fetch: int  # 1 for the first page chosen from the frontier
    space_size: int
    rescored: RankingQuality  # every waiting link scored with the space as it is at this fetch
    as_queued: RankingQuality  # with the priority it got when it was found, as a crawl has it


class Ranker:
    """One arm with its own space, following a crawl it does not steer."""

    def __init__(self, arm: str, space: str, ranking: CascadeRanking, seed: int = 0) -> None:
        self.arm, self.space = arm, space
        self.choices: list[SameLinksChoice] = []
        self.asked = self.unanswered = self.dropped = 0
        self._nlp, self._scorer = ranking.nlp, ranking.links.scorer
        self._scoring = _PageScoring(
            ranking.links.annotator,
            ranking.links.scorer,
            _Decisions(),
            **scoring_settings(ranking.links.buckets, seed),
        )
        self._prioritizer = PrioritizeStage(
            _Decisions(),
            PriorityConfig(),
            strategy_name=DEFAULT_PRIORITY_STRATEGY,
            max_concurrency=1,  # never started: only its arithmetic is used
        )
        self._prioritizer.strategy = ranking.links.strategy
        self._offers: dict[str, tuple[Node, Link]] = {}
        # Priority of each page it queued, as the comments of ``SameLinksChoice`` say.
        self.as_queued: dict[str, float] = {}
        self.rescored: dict[str, float] = {}
        self._scored_with = self._space_version()

    def _space_version(self) -> int:
        space = self._nlp.get_space()
        return 0 if space is None else space.version

    async def read(self, page: SeenPage) -> None:
        """Score the links of a page the crawl has just fetched."""
        node = page.node()
        decided = await self._scoring.decide(node)
        self.asked += len(decided.asked)
        self.unanswered += sum(link.score is None for link in decided.asked)
        self.dropped += len(decided.dropped)
        for name, link, priority in self._priorities(node, decided.queued):
            # A page is queued once, with the priority of the first link to it.
            if name not in self.as_queued:
                self._offers[name] = (node, link)
                self.as_queued[name] = self.rescored[name] = priority

    def _priorities(self, node: Node, links: list[Link]) -> Iterable[tuple[str, Link, float]]:
        for entry in self._prioritizer.compute_priorities(node, links):
            yield page_name(entry["link"].url), entry["link"], entry["priority"]

    async def rescore(self) -> None:
        """Score the waiting links again if the space has changed. What was asked of the LLM
        and what was thrown away stays as it was."""
        if self._space_version() == self._scored_with:
            return
        self._scored_with = self._space_version()
        by_page: dict[Node, list[Link]] = defaultdict(list)
        for node, link in self._offers.values():
            by_page[node].append(link)
        for node, links in by_page.items():
            await self._scorer.score_links(links, node)
            for name, _, priority in self._priorities(node, links):
                self.rescored[name] = priority

    def forget(self, page: str) -> None:
        """The page was fetched, so it waits no more."""
        self._offers.pop(page, None)

    def judge(self, fetch: int, waiting: Sequence[str], steps: np.ndarray) -> None:
        rescored, as_queued = (
            ranking_quality(np.array([scores.get(name, DROPPED) for name in waiting]), steps)
            for scores in (self.rescored, self.as_queued)
        )
        if rescored is not None and as_queued is not None:
            size = self._nlp.space_size()
            self.choices.append(SameLinksChoice(fetch, size, rescored, as_queued))


@dataclass(frozen=True)
class Chance:
    fetch: int
    quality: RankingQuality  # of a blind pick among the waiting links


async def replay(
    visited: Sequence[str],
    pages: Mapping[str, SeenPage],
    rankers: Sequence[Ranker],
    answers: Sequence[PageAnswers],
    steps_left: Callable[[str], int],
) -> list[Chance]:
    """Judge every ranker at every fetch of the crawl that ``visited`` these ``pages``.

    Fetches at which all waiting links were equally good are left out.
    """
    steps: dict[str, int] = {}  # of every waiting page
    seen = set(visited[:1])
    chances = []
    for fetch, (parent, chosen) in enumerate(pairwise(visited), start=1):
        if (page := pages.get(parent)) is not None:
            for judge in answers:
                await judge.read(page)
            for ranker in rankers:
                await ranker.read(page)
                await ranker.rescore()
            found = [page_name(url) for url, _, _ in page.links]
            steps |= {name: steps_left(name) for name in found if name not in seen}
            seen.update(found)
        if chosen not in steps:
            raise ValueError(f"{chosen} was fetched but no visited page offered it")
        waiting, left = list(steps), np.array(list(steps.values()))
        if (chance := chance_quality(left)) is not None:
            chances.append(Chance(fetch, chance))
            for ranker in rankers:
                ranker.judge(fetch, waiting, left)
        del steps[chosen]
        for ranker in rankers:
            ranker.forget(chosen)
    return chances
