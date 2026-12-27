"""A random pick is a low link that was kept; pages nothing else led to are owed to it."""

import asyncio

from crawlviz.benchmark.frontier_choices import RankedLink
from crawlviz.benchmark.graph import BASE_URL
from crawlviz.benchmark.random_picks import PicksLog, RandomPick, opened_by_picks
from crawlviz.config import PERCENTILE_MIN_LINKS
from crawlviz.events import LowScoreLinksEvent
from crawlviz.shared import Domain, Link, Node


def _page(links: int) -> Node:
    """A page whose link number n has the NLP score n / 100."""
    page_links = [Link(f"{BASE_URL}/{number}", str(number), "") for number in range(links)]
    for number, link in enumerate(page_links):
        link._nlp_score = number / 100
    node = Node(1, url=f"{BASE_URL}/parent", domain=Domain("frozen", BASE_URL, ".//a"))
    node.set_links(page_links)
    return node


def _picks(node: Node, dropped: list[int]) -> list[RandomPick]:
    log = PicksLog()
    links = node.get_links()
    asyncio.run(log.put(LowScoreLinksEvent("1", node, [links[n] for n in dropped])))
    links[1].score = 12
    return log.picks


def test_the_low_links_that_were_not_dropped_are_picks() -> None:
    # The lowest fifth of 20 links are 0 to 3; 1 was scored by the LLM, 3 was not.
    assert _picks(_page(20), dropped=[0, 2]) == [
        RandomPick("parent", "1", checked=True),
        RandomPick("parent", "3", checked=False),
    ]


def test_a_small_page_has_no_low_links() -> None:
    assert _picks(_page(PERCENTILE_MIN_LINKS - 1), dropped=[]) == []


def _links(*pairs: str) -> list[RankedLink]:
    return [RankedLink(pair[0], pair[1], 0.5) for pair in pairs]


def test_what_a_pick_leads_to_is_owed_to_it() -> None:
    kept = _links("ab", "ac", "cd")
    assert opened_by_picks("abcd", kept, [RandomPick("a", "c", True)]) == ["c", "d"]


def test_a_page_another_link_led_to_is_not_owed_to_the_pick() -> None:
    kept = _links("ab", "ac", "bc", "cd")
    assert opened_by_picks("abcd", kept, [RandomPick("a", "c", True)]) == []


def test_a_link_seen_only_after_the_fetch_does_not_count() -> None:
    kept = _links("ab", "ac", "bc")
    assert opened_by_picks("acb", kept, [RandomPick("a", "c", True)]) == ["c"]
