"""How good each choice of a crawl was, among all the links it could have followed then.

``FrontierLog`` rides along with a run and notes every link's priority. Afterwards
``frontier_choices`` replays the run fetch by fetch: the links waiting at that moment, their
priorities, and the true steps left from each give one ``RankingQuality`` per fetch.
"""

from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass
from itertools import pairwise
from typing import Any
from urllib.parse import urlsplit

import numpy as np

from crawlviz.benchmark.ranking import RankingQuality, chance_quality, ranking_quality
from crawlviz.benchmark.wiki_graph import UNREACHABLE
from crawlviz.events import PriorityCalculatedEvent


@dataclass(frozen=True)
class RankedLink:
    parent: str  # page names, as a run records them
    page: str
    priority: float


def page_name(url: str) -> str:
    return urlsplit(url).path.removeprefix("/")


class FrontierLog:
    """An observer: pass it to a run as an extra component. It changes nothing."""

    def __init__(self) -> None:
        self.links: list[RankedLink] = []
        # Any: the runner hands each component its own event types.
        self.handlers: Mapping[type, Callable[[Any], Awaitable[None]]] = {
            PriorityCalculatedEvent: self._note
        }

    async def start(self) -> None:
        pass

    async def put(self, event: Any) -> None:
        await self.handlers[type(event)](event)

    async def _note(self, event: PriorityCalculatedEvent) -> None:
        parent = page_name(event.parent.get_url())
        for record in event.records:
            self.links.append(RankedLink(parent, page_name(record["url"]), record["priority"]))


@dataclass(frozen=True)
class FrontierChoice:
    fetch: int  # 1 for the first page chosen from the frontier
    steps_left: int  # true steps left from the page that was fetched
    best_waiting: int  # and from the best page that was waiting
    quality: RankingQuality
    chance: RankingQuality  # of a blind pick among the same links


def frontier_choices(
    visited: Sequence[str], links: Sequence[RankedLink], steps_left: Callable[[str], int]
) -> list[FrontierChoice]:
    """One entry per fetch at which the waiting links were not all equally good."""
    offered: dict[str, list[RankedLink]] = {}
    for link in links:
        offered.setdefault(link.parent, []).append(link)
    waiting: dict[str, float] = {}
    seen = set(visited[:1])
    steps: dict[str, int] = {}
    choices = []
    for fetch, (parent, page) in enumerate(pairwise(visited), start=1):
        for link in offered.pop(parent, []):
            # A page is queued once, with the priority of the first link to it.
            if link.page not in seen:
                seen.add(link.page)
                waiting[link.page] = link.priority
                steps[link.page] = steps_left(link.page)
        if page not in waiting:
            raise ValueError(f"{page} was fetched but no visited page offered it")
        left = np.array([steps[name] for name in waiting])
        quality = ranking_quality(np.array(list(waiting.values())), left)
        chance = chance_quality(left)
        if quality is not None and chance is not None:
            best = int(left[left >= 0].min())
            choices.append(FrontierChoice(fetch, steps[page], best, quality, chance))
        del waiting[page]
    return choices


def lost_best_links(
    visited: Sequence[str],
    links: Sequence[RankedLink],
    offered: Callable[[str], Sequence[str]],
    steps_left: Callable[[str], int],
) -> list[bool]:
    """Per visited page, whether every one of its closest links was thrown away for good.

    Some methods drop links that look bad, and a dropped link never waits in the frontier, so
    ``frontier_choices`` cannot see that mistake. ``offered`` gives all links of a page. A page
    dropped here and queued from elsewhere is not lost. The last page is left out, because a run
    may end before its links are ranked, and so are pages whose links are all equally good.
    """
    known = {link.page for link in links} | set(visited)
    lost = []
    for page in visited[:-1]:
        steps = {name: steps_left(name) for name in offered(page)}
        reachable = [left for left in steps.values() if left != UNREACHABLE]
        if not reachable or len(set(steps.values())) == 1:
            continue
        fewest = min(reachable)
        best = [name for name, left in steps.items() if left == fewest]
        lost.append(not known.intersection(best))
    return lost
