"""How a studied crawl's semantic space starts, and how it grows from there.

A crawl bootstraps its space: the LLM describes the topic, and the descriptions join the topic
itself. ``ColdStart`` leaves that call out, so the space starts with the topic alone. It is a
setting of the studies; the crawler always bootstraps. ``GrowthLog`` notes, page by page, how
large the space is and how many tokens the run has used.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from crawlviz.benchmark.graph import ROBOTS_FILE, CrawlSite
from crawlviz.events import LlmSender
from crawlviz.nlp import ExpansionContext, NLPService

BOOTSTRAPPED = "bootstrapped"
COLD = "cold"
SPACES = (BOOTSTRAPPED, COLD)


class ColdStart:
    """LLM wrapper that answers the topic expansion with nothing, without asking."""

    def __init__(self, llm: LlmSender) -> None:
        self.inner = llm

    def __getattr__(self, name: str) -> Any:  # Any: whatever the wrapped sender counts
        return getattr(self.inner, name)

    async def send(self, context: Any) -> dict[str, Any]:  # Any: LlmSender's own contract
        if isinstance(context, ExpansionContext):
            return {"descriptions": []}
        return await self.inner.send(context)


def starting(space: str, llm: LlmSender) -> LlmSender:
    """The LLM as a run with this space sees it."""
    if space not in SPACES:
        raise ValueError(f"unknown space {space!r}; expected one of {SPACES}")
    return ColdStart(llm) if space == COLD else llm


@dataclass(frozen=True)
class Growth:
    fetch: int  # 0 for the start page
    tokens: int  # used by the run before this fetch, the bootstrap included
    space_size: int  # vectors in the space at this fetch; 0 without a space


class GrowthLog:
    """Notes where a run stands each time it takes a page. It changes nothing."""

    def __init__(self, tokens: Callable[[], int]) -> None:
        self._tokens = tokens
        self._nlp: NLPService | None = None
        self._at: dict[int, Growth] = {}

    @property
    def points(self) -> list[Growth]:
        return list(self._at.values())

    @property
    def entries(self) -> list[dict[str, Any]]:  # Any: JSON, as the space keeps it
        """What the space holds now, in the order it was added. It only ever grows, so its first
        ``space_size`` entries are the space of that moment."""
        space = None if self._nlp is None else self._nlp.get_space()
        return [] if space is None else [entry.metadata for entry in space.entries]

    def watch(self, nlp: NLPService) -> None:
        self._nlp = nlp

    def note(self, fetch: int) -> None:
        """A page asked for again is noted again: its last request is the one that counts."""
        size = 0 if self._nlp is None else self._nlp.space_size()
        self._at[fetch] = Growth(fetch, self._tokens(), size)


class WatchedSite:
    """A site that tells a ``GrowthLog`` before it serves each page."""

    def __init__(self, site: CrawlSite, log: GrowthLog) -> None:
        self._site, self._log = site, log
        self.topic, self.terms, self.label = site.topic, site.terms, site.label

    @property
    def seed(self) -> str:
        return self._site.seed

    def fetcher(self) -> "_WatchedFetcher":
        return _WatchedFetcher(self._site.fetcher(), self._log)


class _WatchedFetcher:
    def __init__(self, fetcher: Any, log: GrowthLog) -> None:  # Any: see CrawlSite.fetcher
        self._fetcher, self._log = fetcher, log

    def __getattr__(self, name: str) -> Any:  # Any: whatever the wrapped fetcher counts
        return getattr(self._fetcher, name)

    async def emit_request(self, params: dict[str, Any]) -> str:  # Any: Fetcher's own contract
        if not params["url"].endswith(f"/{ROBOTS_FILE}"):
            self._log.note(len(self._fetcher.fetched))
        page: str = await self._fetcher.emit_request(params)
        return page
