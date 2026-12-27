"""Which links a crawl kept at random, and which of its pages it owes to them.

The cascade drops a page's lowest-ranked links, all but a small random share. ``PicksLog`` rides
along with a run and notes that share. ``opened_by_picks`` then tells which fetched pages the
crawl would never have known without it: a page counts only if no other kept link led there from
a page that itself needed no pick.
"""

from collections import defaultdict
from collections.abc import Awaitable, Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from crawlviz.benchmark.frontier_choices import RankedLink, page_name
from crawlviz.config import NLP_HIGH_PERCENTILE, NLP_LOW_PERCENTILE, PERCENTILE_MIN_LINKS
from crawlviz.events import LowScoreLinksEvent
from crawlviz.scoring import percentile_cut_offs, ranking_score
from crawlviz.shared import Link


@dataclass(frozen=True)
class RandomPick:
    """A link kept at random. ``checked`` tells whether the LLM scored it: on a page with more
    links than one call takes, the lowest-ranked are kept unseen."""

    parent: str  # page names, as a run records them
    page: str
    checked: bool


class PicksLog:
    """An observer of runs with the cascade's percentile buckets. It changes nothing."""

    def __init__(self) -> None:
        self._kept: list[tuple[str, Link]] = []
        # Any: the runner hands each component its own event types.
        self.handlers: Mapping[type, Callable[[Any], Awaitable[None]]] = {
            LowScoreLinksEvent: self._note
        }

    @property
    def picks(self) -> list[RandomPick]:
        """Read it after the run: the LLM scores a link after it was kept."""
        return [
            RandomPick(parent, page_name(link.url), link.score is not None)
            for parent, link in self._kept
        ]

    async def start(self) -> None:
        pass

    async def put(self, event: Any) -> None:
        await self.handlers[type(event)](event)

    async def _note(self, event: LowScoreLinksEvent) -> None:
        links = event.node.get_links()
        if len(links) < PERCENTILE_MIN_LINKS:
            return  # so small a page has no low links
        low_cut_off, _ = percentile_cut_offs(links, NLP_LOW_PERCENTILE, NLP_HIGH_PERCENTILE)
        dropped = {id(link) for link in event.links}
        parent = page_name(event.node.get_url())
        self._kept += [
            (parent, link)
            for link in links
            if ranking_score(link) < low_cut_off and id(link) not in dropped
        ]


def opened_by_picks(
    visited: Sequence[str], kept: Iterable[RankedLink], picks: Iterable[RandomPick]
) -> list[str]:
    """The fetched pages, in order, that only a random pick made known."""
    picked = {(pick.parent, pick.page) for pick in picks}
    leads_to: dict[str, set[str]] = defaultdict(set)
    for link in kept:
        if (link.parent, link.page) not in picked:
            leads_to[link.parent].add(link.page)
    known_anyway = set(visited[:1])
    opened = []
    for page in visited:
        if page in known_anyway:
            known_anyway |= leads_to[page]
        else:
            opened.append(page)
    return opened
