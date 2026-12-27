"""The crawl study runs each arm on each task once and records how it chose."""

import asyncio
import json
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
from crawlviz.benchmark.wiki_graph import WikiGraph
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.offline.scripted_llm import ScriptedLlm

MODELS = Models(ScriptedLlm(), HashingEmbeddingEngine())
TASK = CrawlTask("voyage", "le but du voyage", "Départ", ["But"])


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
    assert [entry["text"] for entry in cold["space_entries"][:1]] == [TASK.topic]
    # The space keeps no text for its start descriptions, so the run has to.
    unnamed = [entry for entry in bootstrapped["space_entries"] if "text" not in entry]
    assert len(bootstrapped["start_descriptions"]) == len(unnamed) == 2
    assert cold["start_descriptions"] == []
    for run in (bootstrapped, cold):
        assert len(run["space_entries"]) >= run["growth"][-1]["space_size"]
    assert runs["voyage__bfs__5.json"]["space_entries"] == []


@pytest.mark.slow
def test_the_llm_is_switched_off_once_the_space_has_learned_enough(
    graph: WikiGraph, tmp_path: Path
) -> None:
    plan = Plan(tmp_path, budget=5, arms=("no_llm", "llm_only_path"), switch_off=(0, 1_000))
    asyncio.run(run_study(graph, [TASK], plan, MODELS))
    runs = {run["arm"]: run for run in (json.loads(file.read_text()) for file in plan.runs(TASK))}
    # Without the LLM there is nothing to switch off.
    assert sorted(runs) == ["llm_only_path", "llm_only_path@0", "llm_only_path@1000", "no_llm"]
    never, at_once, too_late = (
        runs[arm] for arm in ("llm_only_path", "llm_only_path@0", "llm_only_path@1000")
    )
    assert at_once["llm_answers"] == 1  # the topic expansion
    assert too_late["visited"] == never["visited"]
    assert too_late["llm_answers"] == never["llm_answers"] > 1


def test_other_shares_of_random_picks_are_other_runs_of_the_cascade_only(tmp_path: Path) -> None:
    arms = ("bfs", "no_llm", "llm_all", "cascade_path")
    plan = Plan(tmp_path, budget=5, arms=arms, low_samples=(0, 0.05), seeds=(0, 1))
    assert [variant.name for variant in plan.variants()] == [
        *arms,
        "cascade_path~0#0",
        "cascade_path~0#1",
        "cascade_path~0.05#0",
        "cascade_path~0.05#1",
    ]


@pytest.mark.slow
def test_a_run_says_what_it_drew_and_owes_to_its_draws(graph: WikiGraph, tmp_path: Path) -> None:
    plan = Plan(tmp_path, budget=5, arms=("cascade_path",), low_samples=(0.5,), seeds=(3,))
    asyncio.run(run_study(graph, [TASK], plan, MODELS))
    runs = {run["arm"]: run for run in (json.loads(file.read_text()) for file in plan.runs(TASK))}
    assert sorted(runs) == ["cascade_path", "cascade_path~0.5#3"]
    drawn = runs["cascade_path~0.5#3"]
    assert (drawn["low_sample"], drawn["seed"]) == (0.5, 3)
    # No page of this site has enough links for a low bucket, so nothing is drawn.
    assert drawn["random_picks"] == drawn["opened_by_picks"] == []


def test_other_shares_of_checked_links_are_other_runs_of_the_cascade_only(tmp_path: Path) -> None:
    plan = Plan(tmp_path, budget=5, arms=("bfs", "llm_all", "cascade_path"), high_checked=(0.5, 1))
    names = [variant.name for variant in plan.variants()]
    assert names == ["bfs", "llm_all", "cascade_path", "cascade_path+0.5", "cascade_path+1"]


def test_closing_hubs_makes_the_way_longer_or_leaves_none(graph: WikiGraph) -> None:
    def steps(start: str, most_in_links: int | None) -> int:
        task = CrawlTask("t", "le but", start, ["But"], most_in_links)
        prepared = prepare(graph, task)
        return int(prepared.steps[prepared.site.start])

    assert steps("Départ", None) == steps("Départ", 1) == 2
    assert steps("Mur", None) == 2  # through France, which every page links to
    with pytest.raises(ValueError, match="no route leads from 'Mur'"):
        steps("Mur", 1)
