"""Each fetch of a run is judged against everything that was waiting at that moment."""

import asyncio

import pytest

from crawlviz.benchmark.frontier_choices import (
    FrontierLog,
    RankedLink,
    frontier_choices,
    lost_best_links,
)
from crawlviz.benchmark.graph import FrozenGraph
from crawlviz.benchmark.runner import run_policy

STEPS = {"seed": 2, "good": 1, "bad": 4, "goal": 0, "dead": -1}
LINKS = [
    RankedLink("seed", "bad", 0.9),
    RankedLink("seed", "good", 0.5),
    RankedLink("bad", "dead", 0.1),
    RankedLink("bad", "good", 0.95),  # already waiting: the first priority counts
    RankedLink("good", "goal", 0.8),
]


def test_a_wrong_choice_is_measured_against_the_best_one_waiting() -> None:
    choices = frontier_choices(["seed", "bad", "good", "goal"], LINKS, STEPS.__getitem__)
    assert [(c.fetch, c.steps_left, c.best_waiting) for c in choices] == [
        (1, 4, 1),
        (2, 1, 1),
        (3, 0, 0),
    ]
    assert [c.quality.best_first for c in choices] == [0.0, 1.0, 1.0]
    assert choices[0].quality.wasted_steps == 3
    assert choices[1].quality.links == 2
    # A blind pick between the pages 4 and 1 steps away.
    assert (choices[0].chance.best_first, choices[0].chance.wasted_steps) == (0.5, 1.5)
    assert choices[0].chance.focus == 0


def test_a_fetch_nobody_offered_is_refused() -> None:
    with pytest.raises(ValueError, match="goal was fetched"):
        frontier_choices(["seed", "goal"], LINKS, STEPS.__getitem__)


def test_the_log_of_a_real_run_explains_every_fetch() -> None:
    pages = {"s": ["a", "b"], "a": ["c", "b"], "b": ["d"], "c": [], "d": []}
    frozen = {
        name: {
            "title": name,
            "text": name,
            "links": [{"to": to, "anchor": to, "context": to} for to in links],
        }
        for name, links in pages.items()
    }
    graph = FrozenGraph("s", frozen, topic="d")
    log = FrontierLog()
    result = asyncio.run(run_policy(graph, "bfs", budget=5, extra_components=[log]))
    steps = {"s": 2, "a": 2, "b": 1, "c": -1, "d": 0}
    choices = frontier_choices(result.visited, log.links, steps.__getitem__)
    assert len(result.visited) == 5
    assert choices[0].best_waiting == 1


def test_a_page_whose_best_links_were_all_dropped_is_counted() -> None:
    steps = {"s": 3, "a": 2, "b": 1, "c": 4, "d": 0, "e": 5}
    offered = {"s": ["a", "b", "c"], "a": ["d", "e"], "c": ["e"], "e": ["d"]}
    links = [RankedLink("s", "a", 0.9), RankedLink("s", "c", 0.5), RankedLink("a", "e", 0.4)]

    def lost(visited: list[str], *more: RankedLink) -> list[bool]:
        return lost_best_links(visited, [*links, *more], offered.__getitem__, steps.__getitem__)

    # s dropped b and a dropped d; c offers one link, so it had nothing to choose.
    assert lost(["s", "a", "c", "e"]) == [True, True]
    assert lost(["s", "a", "c", "e"], RankedLink("e", "d", 0.1)) == [True, False]
    assert lost(["s", "a"]) == [True]  # the run may have ended before a's links were ranked
