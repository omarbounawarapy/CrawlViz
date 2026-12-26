"""Every arm is judged on the links waiting in one crawl, and ranks them as its own crawl would."""

import asyncio
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from crawlviz.benchmark.frontier_choices import FrontierLog
from crawlviz.benchmark.graph import BASE_URL, FrozenGraph, synthetic_graph
from crawlviz.benchmark.runner import cascade_ranking, run_cascade
from crawlviz.benchmark.same_links import (
    ATTEMPTS,
    DROPPED,
    PageAnswers,
    PageLog,
    Ranker,
    SeenPage,
    replay,
)
from crawlviz.benchmark.space_start import BOOTSTRAPPED, COLD, SPACES, SpaceStart
from crawlviz.llm import LlmOutputError
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.offline.scripted_llm import ScriptedLlm
from crawlviz.shared import Domain, Link, Node

PAGES = 60
GRAPH_SEED = 3  # its start page leads to nearly every other page
BUDGET = 40
STRATEGY = "TOPICAL"
MODEL = ("t", "m")
EXPANSION = {"llm_type": "t", "llm_model": "m", "style": "rich", "num_descriptions": 2}
ENGINE = HashingEmbeddingEngine()
ARMS: dict[str, dict[str, Any]] = {
    "embeddings": {"arm": "no_llm"},
    "cascade": {"arm": "cascade"},
    "llm_only": {"arm": "llm_all", "llm_weight": 1.0},
}


def _graph() -> FrozenGraph:
    graph = synthetic_graph(PAGES, GRAPH_SEED)
    graph.topic = "insulin and the pancreas"
    return graph


async def _ranker(arm: str, space: str, answers: PageAnswers | None, folder: Path) -> Ranker:
    ranking = await cascade_ranking(
        _graph().topic,
        SpaceStart(ScriptedLlm(), space),
        EXPANSION,
        STRATEGY,
        MODEL,
        folder / f"{arm}-{space}",
        engine=ENGINE,
        **ARMS[arm],
    )
    if arm != "embeddings" and answers is not None:
        ranking = ranking.asking(answers)
    return Ranker(arm, space, ranking)


def _steps(page: str) -> int:
    """Made-up distances, the same on every run."""
    return sum(page.encode()) % 5


async def _follow(driver: str, folder: Path) -> tuple[list[str], FrontierLog, dict[Any, Ranker]]:
    """A crawl of one arm, and every arm's ranking of the links that waited in it."""
    frontier, pages = FrontierLog(), PageLog()
    result = await run_cascade(
        _graph(),
        BUDGET,
        0,
        ScriptedLlm(),
        {"mode": "document", "fields": {}},
        EXPANSION,
        STRATEGY,
        MODEL,
        folder / "driver",
        engine=ENGINE,
        extra_components=[frontier, pages],
        **ARMS[driver],
    )
    assert result.health.valid, result.health.problems
    asked = await cascade_ranking(
        _graph().topic,
        ScriptedLlm(),
        EXPANSION,
        STRATEGY,
        MODEL,
        folder / "asked",
        engine=ENGINE,
    )
    answers = PageAnswers(asked.links.annotator)
    rankers = {
        (arm, space): await _ranker(arm, space, answers, folder) for arm in ARMS for space in SPACES
    }
    await replay(result.visited, pages.pages, list(rankers.values()), [answers], _steps)
    return result.visited, frontier, rankers


@pytest.mark.slow
@pytest.mark.parametrize("driver", ["cascade", "llm_only"])
def test_a_ranker_gives_each_link_the_priority_its_own_crawl_gave_it(
    driver: str, tmp_path: Path
) -> None:
    visited, frontier, rankers = asyncio.run(_follow(driver, tmp_path))
    crawled: dict[str, float] = {}
    for link in frontier.links:
        if link.parent != visited[-1]:  # nothing is chosen after the last page
            crawled.setdefault(link.page, link.priority)
    assert len(crawled) > 1
    assert rankers[driver, BOOTSTRAPPED].as_queued == crawled


@pytest.mark.slow
def test_the_space_shows_wherever_the_embeddings_have_a_say_and_nowhere_else(
    tmp_path: Path,
) -> None:
    _, _, rankers = asyncio.run(_follow("llm_only", tmp_path))
    spaces = {arm: [rankers[arm, space] for space in SPACES] for arm in ARMS}

    control = spaces["llm_only"]
    assert control[0].unanswered == control[1].unanswered == 0
    assert control[0].rescored == control[1].rescored
    for one, other in zip(control[0].choices, control[1].choices, strict=True):
        assert (one.rescored, one.as_queued) == (other.rescored, other.as_queued)

    for arm in ("embeddings", "cascade"):
        assert spaces[arm][0].rescored != spaces[arm][1].rescored
    # Without the LLM a space never grows, so no link is ever scored again.
    for ranker in spaces["embeddings"]:
        assert len({choice.space_size for choice in ranker.choices}) == 1
        assert ranker.rescored == ranker.as_queued
    grown = [ranker.choices[-1].space_size for ranker in control]
    assert min(grown) > max(ranker.choices[0].space_size for ranker in control)


@pytest.mark.slow
def test_waiting_links_are_scored_again_when_the_space_has_grown(tmp_path: Path) -> None:
    _, _, rankers = asyncio.run(_follow("llm_only", tmp_path))
    ranker = rankers["cascade", COLD]
    assert ranker.choices[-1].space_size > 1
    assert ranker.rescored != ranker.as_queued
    assert ranker.rescored.keys() == ranker.as_queued.keys()


def _page(name: str, links: int) -> SeenPage:
    domain = Domain("frozen", BASE_URL, ".//a")
    words = _graph().topic.split()
    # Links that share more and more words with the topic.
    found = tuple(
        (f"{BASE_URL}/{name}{i}", " ".join([str(i), *words[: i % 5]]), "") for i in range(links)
    )
    return SeenPage(0, f"{BASE_URL}/{name}", domain, 0, "text", found)


def test_a_link_the_arm_threw_away_is_ranked_last(tmp_path: Path) -> None:
    async def judged() -> Ranker:
        ranker = await _ranker("cascade", COLD, None, tmp_path)
        page = _page("a", 20)
        # Exactly the links it kept are one step away.
        await ranker.read(page)
        kept = set(ranker.as_queued)
        names = [f"a{i}" for i in range(20)]
        ranker.judge(1, names, np.array([1 if name in kept else 2 for name in names]))
        return ranker

    ranker = asyncio.run(judged())
    assert ranker.dropped > 0
    assert len(ranker.as_queued) == 20 - ranker.dropped
    assert min(ranker.as_queued.values()) > DROPPED
    assert ranker.choices[0].as_queued.focus == 1


class _Unreadable:
    """An LLM whose first ``failures`` answers cannot be read."""

    def __init__(self, failures: int) -> None:
        self.failures = failures

    async def score_links(self, node: Node, links: list[Link]) -> list[Link]:
        self.failures -= 1
        if self.failures >= 0:
            raise LlmOutputError("not JSON")
        for link in links:
            link.score = 50
        return links


def test_an_unreadable_answer_is_asked_for_again_a_few_times() -> None:
    async def scores(failures: int) -> list[int | None]:
        answers, page = PageAnswers(_Unreadable(failures)), _page("a", 3)
        await answers.read(page)
        node = page.node()
        return [link.score for link in await answers.score_links(node, node.get_links())]

    assert asyncio.run(scores(ATTEMPTS - 1)) == [50, 50, 50]
    with pytest.raises(LlmOutputError):
        asyncio.run(scores(ATTEMPTS))


def test_a_fetch_nobody_offered_is_refused() -> None:
    with pytest.raises(ValueError, match="elsewhere was fetched"):
        asyncio.run(replay(["a", "elsewhere"], {"a": _page("a", 3)}, [], [], _steps))
