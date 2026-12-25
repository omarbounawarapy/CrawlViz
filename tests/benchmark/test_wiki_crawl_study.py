"""The crawl study runs each arm on each task once and records how it chose."""

import asyncio
import json
from collections.abc import Iterator
from pathlib import Path

import pytest

from crawlviz.benchmark.wiki_crawl_study import (
    CrawlTask,
    Models,
    Plan,
    prepare,
    run_study,
    summary_line,
)
from crawlviz.benchmark.wiki_dump import build_part, join_parts
from crawlviz.benchmark.wiki_graph import WikiGraph
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.offline.scripted_llm import ScriptedLlm
from tests.benchmark.test_wiki_dump import write_dump

PAGES = [
    ("Départ", 0, "Le [[Pont]] mène loin, le [[Mur]] non, et la [[France]] est grande."),
    ("Pont", 0, "Un pont vers le [[But]] et la [[France]]."),
    ("Mur", 0, "Un mur en [[France]], fait de [[Brique à/b]]."),
    ("Brique à/b", 0, "Une brique. Voir [[France]]."),
    ("France", 0, "Un pays. Voir le [[But]]."),
    ("But", 0, "Le but du voyage."),
]
MODELS = Models(ScriptedLlm(), HashingEmbeddingEngine())
TASK = CrawlTask("voyage", "le but du voyage", "Départ", ["But"])


@pytest.fixture
def graph(tmp_path: Path) -> Iterator[WikiGraph]:
    write_dump(tmp_path / "a.xml.bz2", PAGES)
    build_part(tmp_path / "a.xml.bz2", tmp_path / "part00.sqlite")
    join_parts([tmp_path / "part00.sqlite"], tmp_path)
    graph = WikiGraph(tmp_path)
    yield graph
    graph.close()


@pytest.mark.slow
def test_each_arm_is_run_once_and_its_choices_are_recorded(
    graph: WikiGraph, tmp_path: Path
) -> None:
    arms = ("bfs", "no_llm", "cascade", "llm_all", "llm_only_path")
    plan = Plan(tmp_path / "study", budget=5, arms=arms)
    asyncio.run(run_study(graph, [TASK], plan, MODELS))
    files = sorted((tmp_path / "study" / "runs").iterdir())
    runs = {run["arm"]: run for run in (json.loads(file.read_text("utf-8")) for file in files)}
    assert set(runs) == set(arms)
    for run in runs.values():
        assert run["valid"], run["problems"]
        assert run["start_steps"] == run["visited_steps"][0] == 2
        assert "INVALID" not in summary_line(run)
    # The other two arms drop links that look bad, which leaves no choice on a site this small.
    assert runs["bfs"]["choices"]
    assert runs["llm_all"]["choices"]
    assert runs["bfs"]["llm_answers"] == 0
    # Breadth first drops nothing, so nothing may be counted as lost there.
    assert runs["bfs"]["lost_best_links"] and not any(runs["bfs"]["lost_best_links"])
    assert runs["llm_all"]["llm_answers"] > 1  # the expansion, then the pages

    written = [file.stat().st_mtime_ns for file in files]
    asyncio.run(run_study(graph, [TASK], plan, MODELS))
    assert [file.stat().st_mtime_ns for file in files] == written


@pytest.mark.slow
def test_the_llm_alone_crawls_the_same_from_either_space(graph: WikiGraph, tmp_path: Path) -> None:
    plan = Plan(tmp_path, budget=5, arms=("bfs", "llm_only_path"), spaces=("bootstrapped", "cold"))
    asyncio.run(run_study(graph, [TASK], plan, MODELS))
    runs = {file.name: json.loads(file.read_text("utf-8")) for file in plan.runs(TASK)}
    # Breadth first has no space, so it is run once.
    assert sorted(runs) == [
        "voyage__bfs__5.json",
        "voyage__llm_only_path__5.json",
        "voyage__llm_only_path__cold__5.json",
    ]
    bootstrapped = runs["voyage__llm_only_path__5.json"]
    cold = runs["voyage__llm_only_path__cold__5.json"]
    assert bootstrapped["choices"] == cold["choices"] != []
    assert bootstrapped["visited"] == cold["visited"]
    assert [run["growth"][0]["space_size"] for run in (bootstrapped, cold)] == [3, 1]


def test_closing_hubs_makes_the_way_longer_or_leaves_none(graph: WikiGraph) -> None:
    def steps(start: str, most_in_links: int | None) -> int:
        task = CrawlTask("t", "le but", start, ["But"], most_in_links)
        prepared = prepare(graph, task)
        return int(prepared.steps[prepared.site.start])

    assert steps("Départ", None) == steps("Départ", 1) == 2
    assert steps("Mur", None) == 2  # through France, which every page links to
    with pytest.raises(ValueError, match="no route leads from 'Mur'"):
        steps("Mur", 1)
