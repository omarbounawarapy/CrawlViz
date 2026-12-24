"""The offline graph is read back: titles, pages, links and distances."""

import sqlite3
from collections.abc import Iterator
from itertools import pairwise
from pathlib import Path

import pytest

from crawlviz.benchmark import wiki_graph
from crawlviz.benchmark.wiki_dump import build_part, join_parts
from crawlviz.benchmark.wiki_graph import UNREACHABLE, WikiGraph
from tests.benchmark.test_wiki_dump import write_dump

# A -> B -> C -> D, A -> C; E links to A; nothing links to E and D links nowhere.
FIRST = [("A", 0, "[[B]] [[C]] [[Catégorie:Lettres]]"), ("B", 0, "[[C]]")]
SECOND = [
    ("C", 0, "[[Dé]]"),
    ("D", 0, "Fin."),
    ("E", 0, "[[A]]"),
    ("Dé", 0, "#REDIRECT [[D]]"),
]


@pytest.fixture
def graph(tmp_path: Path) -> Iterator[WikiGraph]:
    parts = []
    for i, pages in enumerate((FIRST, SECOND)):
        dump = tmp_path / f"{i}.xml.bz2"
        write_dump(dump, pages)
        parts.append(tmp_path / f"part{i:02}.sqlite")
        build_part(dump, parts[-1])
    join_parts(parts, tmp_path)
    graph = WikiGraph(tmp_path)
    yield graph
    graph.close()


def test_articles_are_found_and_read(graph: WikiGraph) -> None:
    assert [graph.title(i) for i in range(len(graph))] == ["A", "B", "C", "D", "E"]
    assert graph.find("dé") == graph.find("D") == 3
    assert "<h1>C</h1>" in graph.html(2)
    assert graph.categories(0) == ["Lettres"]
    assert not graph.is_disambiguation(0)
    assert graph.links(0).tolist() == [1, 2]
    with pytest.raises(KeyError, match="Absent"):
        graph.find("Absent")
    with pytest.raises(IndexError):
        graph.title(5)
    with pytest.raises(sqlite3.OperationalError):
        graph._parts[0].execute("DELETE FROM article")


@pytest.mark.parametrize("block", [1, 2, 100])
def test_distances(graph: WikiGraph, block: int, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(wiki_graph, "LINKS_PER_BLOCK", block)
    assert graph.steps_to([3]).tolist() == [2, 2, 1, 0, 3]
    assert graph.steps_to([1, 3]).tolist() == [1, 0, 1, 0, 2]
    assert graph.steps_from([0]).tolist() == [0, 1, 1, 2, UNREACHABLE]


def test_without_its_hub_the_graph_has_longer_routes(tmp_path: Path) -> None:
    # Every page links to the hub, and the hub links to the goal; the other route is a chain.
    chain = [f"P{i}" for i in range(6)]
    pages = [(name, 0, f"[[Hub]] [[{after}]]") for name, after in pairwise([*chain, "But"])]
    pages += [("Hub", 0, "[[But]]"), ("But", 0, "Fin.")]
    write_dump(tmp_path / "a.bz2", pages)
    build_part(tmp_path / "a.bz2", tmp_path / "part00.sqlite")
    join_parts([tmp_path / "part00.sqlite"], tmp_path)
    graph = WikiGraph(tmp_path)
    start, goal = graph.find("P0"), graph.find("But")
    assert graph.steps_to([goal])[start] == 2
    is_open = graph.links_without_hubs(5, [goal])
    assert graph.steps_to([goal], is_open)[start] == 6
    # Six pages link to the hub, two to the goal: as a goal, the hub keeps its links.
    hub = graph.find("Hub")
    assert graph.steps_to([hub], graph.links_without_hubs(1, [hub]))[start] == 1
    graph.close()
