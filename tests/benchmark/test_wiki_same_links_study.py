"""One file per task and driver holds every arm's choices, with either space."""

import asyncio
import json
from pathlib import Path

import pytest

from crawlviz.benchmark.wiki_graph import WikiGraph
from crawlviz.benchmark.wiki_same_links_study import SameLinksPlan, run_study
from tests.benchmark.test_wiki_crawl_study import MODELS, TASK


@pytest.mark.slow
def test_each_driver_is_followed_once(graph: WikiGraph, tmp_path: Path) -> None:
    plan = SameLinksPlan(tmp_path / "study", budget=5)
    asyncio.run(run_study(graph, [TASK], plan, MODELS))
    files = list(plan.files(TASK))
    assert sorted((tmp_path / "study" / "same-links").iterdir()) == sorted(files)
    for file in files:
        run = json.loads(file.read_text("utf-8"))
        assert run["valid"], run["problems"]
        fetches = [chance["fetch"] for chance in run["chances"]]
        assert fetches
        assert {(ranking["arm"], ranking["space"]) for ranking in run["rankings"]} == {
            (arm, space) for arm in plan.arms for space in plan.spaces
        }
        for ranking in run["rankings"]:
            assert [choice["fetch"] for choice in ranking["choices"]] == fetches
        alone = [ranking for ranking in run["rankings"] if ranking["arm"] == "llm_only_path"]
        assert [ranking["unanswered"] for ranking in alone] == [0, 0]
        judged = [
            [(choice["rescored"], choice["as_queued"]) for choice in ranking["choices"]]
            for ranking in alone
        ]
        assert judged[0] == judged[1]

    written = [file.stat().st_mtime_ns for file in files]
    asyncio.run(run_study(graph, [TASK], plan, MODELS))
    assert [file.stat().st_mtime_ns for file in files] == written
