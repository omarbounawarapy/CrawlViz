"""The frozen graph: names, titles, labels, statistics and the pages it serves."""

from collections.abc import Sequence
from pathlib import Path
from typing import Any

import pytest

from crawlviz.benchmark import FrozenGraph
from crawlviz.benchmark.graph import ABSENT_PAGE_MODES, GraphFetcher
from crawlviz.benchmark.graph_stats import stats, to_tex
from crawlviz.benchmark.record import wiki_name
from crawlviz.fetch import RobotsPolicy


async def test_recorded_pages_are_served_as_the_markup_extraction_expects() -> None:
    graph = FrozenGraph(
        seed="A",
        pages={
            "A": {
                "relevant": None,
                "title": "Alpha",
                "text": "About <alpha>.",
                "links": [{"to": "B", "anchor": "Beta & co"}],
            },
            "B": {"relevant": None, "title": "Beta", "text": "More.", "links": []},
        },
    )
    body = await graph.fetcher().emit_request({"url": "https://frozen.test/A"})
    assert 'id="firstHeading">Alpha<' in body
    assert "About &lt;alpha&gt;." in body
    assert 'href="/B">Beta &amp; co<' in body


@pytest.mark.parametrize("absent", ABSENT_PAGE_MODES)
async def test_frozen_graph_has_no_robots_file_so_robots_allows_its_pages(absent: str) -> None:
    # A real server without robots.txt answers 404, which RobotsPolicy reads as
    # "allow all". The read is not a page of the graph: no budget, no absent hit.

    graph = FrozenGraph(seed="A", pages={"A": {"label": 0, "links": []}})
    fetcher = GraphFetcher(graph, absent=absent)
    assert await RobotsPolicy(fetcher, "CrawlViz/1.0").allowed("https://frozen.test/A")
    assert fetcher.fetched == []
    assert fetcher.absent_hits == 0


def test_wiki_name_keeps_only_articles() -> None:
    assert wiki_name("/wiki/Tunis#Histoire") == "Tunis"
    assert wiki_name("https://fr.wikipedia.org/wiki/Universit%C3%A9") == "Universit%C3%A9"
    assert wiki_name("/wiki/Fichier:X.png") is None
    assert wiki_name("/wiki/AC/DC") is None
    assert wiki_name("/w/index.php?title=X") is None


async def test_graph_names_are_encoded_the_way_the_crawler_asks_for_them() -> None:
    graph = FrozenGraph(
        seed="Université",
        pages={
            "Université": {
                "relevant": False,
                "title": "U",
                "text": "t",
                "links": [{"to": "Économie_(discipline)", "anchor": "eco"}],
            },
            "Économie_(discipline)": {"relevant": False, "title": "E", "text": "t", "links": []},
        },
    )
    assert graph.seed == "Universit%C3%A9"
    assert set(graph.pages) == {"Universit%C3%A9", "%C3%89conomie_(discipline)"}
    assert graph.pages["Universit%C3%A9"]["links"][0]["to"] == "%C3%89conomie_(discipline)"
    body = await graph.fetcher().emit_request(
        {"url": "https://frozen.test/%C3%89conomie_(discipline)"}
    )
    assert "E" in body


def test_duplicate_titles_are_reported_and_can_be_merged() -> None:
    def page(title: str, *targets: str) -> dict[str, Any]:
        return {
            "relevant": False,
            "title": title,
            "text": "t",
            "links": [{"to": t, "anchor": t} for t in targets],
        }

    graph = FrozenGraph(
        seed="A",
        pages={
            "A": page("A", "B", "C"),
            "B": page("Beta", "D"),
            "C": page("Beta", "E"),
            "D": page("D"),
            "E": page("E"),
        },
    )
    assert graph.duplicate_titles() == {"Beta": ["B", "C"]}
    graph.merge("B", "C")
    assert "C" not in graph.pages
    assert [x["to"] for x in graph.pages["A"]["links"]] == ["B"]
    assert {x["to"] for x in graph.pages["B"]["links"]} == {"D", "E"}
    assert not graph.duplicate_titles()


def test_loading_a_graph_with_duplicate_titles_warns(tmp_path: Path) -> None:
    page = {"relevant": False, "title": "Same", "text": "t", "links": []}
    path = tmp_path / "g.json"
    FrozenGraph(seed="A", pages={"A": dict(page), "B": dict(page)}).save(path)
    with pytest.warns(UserWarning, match="shared by several pages"):
        FrozenGraph.load(path)


def test_graded_labels_fall_back_to_relevant_and_tolerate_missing_fields() -> None:
    graph = FrozenGraph(
        seed="A",
        pages={
            "A": {"label": 2, "links": []},
            "B": {"label": 1, "links": []},
            "C": {"relevant": True, "links": []},
            "D": {"relevant": False, "links": []},
            "E": {"relevant": None, "label": None, "links": []},
        },
    )
    assert [graph.label(n) for n in "ABCDE"] == [2, 1, 1, 0, 0]
    assert graph.relevant() == {"A", "B", "C"}


def test_graph_stats_counts_depths_labels_and_absent_links() -> None:
    def link(to: str) -> dict[str, str]:
        return {"to": to, "anchor": to}

    graph = FrozenGraph(
        seed="A",
        pages={
            "A": {"label": 0, "links": [link("B"), link("C"), link("GONE")]},
            "B": {"label": 1, "links": [link("D")]},
            "C": {"label": 0, "links": [link("D")]},
            "D": {"label": 2, "links": []},
            "E": {"label": 2, "links": [link("A")]},  # relevant, not reachable from the seed
        },
    )
    s = stats(graph)
    assert (s["pages"], s["edges"], s["absent_links"], s["reachable"]) == (5, 6, 1, 4)
    assert s["out_degree"] == {"mean": 1.2, "median": 1, "max": 3}
    assert s["depth_histogram"] == {0: 1, 1: 2, 2: 1}
    assert s["labels"] == {0: 2, 1: 1, 2: 2}
    assert s["relevant_per_depth"][1] == {"pages": 2, "label1": 1, "label2": 0}
    assert s["relevant_per_depth"][2]["label2"] == 1
    assert s["relevant_unreachable"] == 1
    assert r"\begin{tabular}" in to_tex(s)


def test_grading_problems_flag_ungraded_and_sparse_graphs() -> None:
    def graph(labels: Sequence[int | None]) -> FrozenGraph:
        return FrozenGraph(
            seed="p0",
            pages={
                f"p{i}": {**({"label": v} if v is not None else {"relevant": False}), "links": []}
                for i, v in enumerate(labels)
            },
        )

    assert "no 0/1/2 label" in graph([None, 0, 1]).grading_problems()[0]
    assert "no label-2" in " ".join(graph([0] * 5 + [1] * 40).grading_problems())
    assert "only 3 relevant" in " ".join(graph([0, 1, 2, 2]).grading_problems())
    assert graph([0] * 5 + [1] * 30 + [2] * 3).grading_problems() == []
