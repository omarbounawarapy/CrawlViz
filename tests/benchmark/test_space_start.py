"""A cold start leaves out the topic expansion and nothing else, and growth is noted per page."""

import asyncio
from pathlib import Path

import pytest

from crawlviz.benchmark.graph import synthetic_graph
from crawlviz.benchmark.llm_cache import CachedLlm
from crawlviz.benchmark.runner import run_cascade
from crawlviz.benchmark.space_start import (
    BOOTSTRAPPED,
    COLD,
    Growth,
    GrowthLog,
    SpaceStart,
    WatchedSite,
)
from crawlviz.llm import LlmContext
from crawlviz.nlp import ExpansionContext
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.offline.scripted_llm import ScriptedLlm

PAGES = 60
GRAPH_SEED = 3  # its start page leads to nearly every other page
BUDGET = 20
TOKENS_PER_ANSWER = (10, 5)
EXPANSION = {"llm_type": "t", "llm_model": "m", "style": "rich", "num_descriptions": 2}


class CountingLlm(ScriptedLlm):
    def __init__(self) -> None:
        self.expansions = 0

    async def send(self, context: LlmContext) -> dict[str, object]:
        self.expansions += isinstance(context, ExpansionContext)
        context.set_usage(*TOKENS_PER_ANSWER)
        return await super().send(context)


async def _grow(space: str, arm: str, work_dir: Path) -> tuple[list[Growth], int]:
    """The growth of one run, and how often the topic was expanded."""
    counting = CountingLlm()
    llm = CachedLlm(counting, work_dir / f"{space}-{arm}.jsonl")
    log = GrowthLog(lambda: llm.input_tokens + llm.output_tokens)
    graph = synthetic_graph(PAGES, GRAPH_SEED)
    graph.topic = "insulin and the pancreas"
    result = await run_cascade(
        WatchedSite(graph, log),
        BUDGET,
        0,
        SpaceStart(llm, space),
        {"mode": "document", "fields": {}},
        EXPANSION,
        "TOPICAL",
        ("t", "m"),
        work_dir / f"{space}-{arm}",
        arm=arm,
        engine=HashingEmbeddingEngine(),
        on_space=log.watch,
    )
    assert result.health.valid, result.health.problems
    # The budget may end the run just after another page was asked for.
    return log.points[: len(result.visited)], counting.expansions


def test_only_the_expansion_is_left_unanswered() -> None:
    llm = CountingLlm()
    cold = SpaceStart(llm, COLD)
    expansion = ExpansionContext("t", "m", "Describe the topic.")
    assert asyncio.run(cold.send(expansion)) == {"descriptions": []}
    assert llm.expansions == 0
    other = LlmContext("t", "m", "Rank these.")
    assert asyncio.run(cold.send(other)) == asyncio.run(llm.send(other))
    bootstrapped = SpaceStart(llm, BOOTSTRAPPED)
    answer = asyncio.run(bootstrapped.send(expansion))
    assert llm.expansions == 1
    assert bootstrapped.descriptions == answer["descriptions"] != []
    assert cold.descriptions == []
    with pytest.raises(ValueError, match="unknown space 'warm'"):
        SpaceStart(llm, "warm")


@pytest.mark.slow
def test_a_cold_space_starts_with_the_topic_alone_and_grows_from_the_answers(
    tmp_path: Path,
) -> None:
    cold, asked = asyncio.run(_grow(COLD, "llm_all", tmp_path))
    assert asked == 0
    assert [point.fetch for point in cold] == list(range(BUDGET))
    assert (cold[0].space_size, cold[0].tokens) == (1, 0)
    assert cold[-1].space_size > 1
    assert cold[-1].tokens > 0
    sizes = [point.space_size for point in cold]
    assert sizes == sorted(sizes)

    bootstrapped, asked = asyncio.run(_grow(BOOTSTRAPPED, "llm_all", tmp_path))
    assert asked == 1
    assert (bootstrapped[0].space_size, bootstrapped[0].tokens) == (3, sum(TOKENS_PER_ANSWER))


@pytest.mark.slow
def test_without_an_llm_the_space_never_grows(tmp_path: Path) -> None:
    points, _ = asyncio.run(_grow(COLD, "no_llm", tmp_path))
    assert {(point.space_size, point.tokens) for point in points} == {(1, 0)}
