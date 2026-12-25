"""A tiny encyclopedia for the studies of the offline Wikipedia."""

from collections.abc import Iterator
from pathlib import Path

import pytest

from crawlviz.benchmark.wiki_dump import build_part, join_parts
from crawlviz.benchmark.wiki_graph import WikiGraph
from tests.benchmark.test_wiki_dump import write_dump

PAGES = [
    ("Départ", 0, "Le [[Pont]] mène loin, le [[Mur]] non, et la [[France]] est grande."),
    ("Pont", 0, "Un pont vers le [[But]] et la [[France]]."),
    ("Mur", 0, "Un mur en [[France]], fait de [[Brique à/b]]."),
    ("Brique à/b", 0, "Une brique. Voir [[France]]."),
    ("France", 0, "Un pays. Voir le [[But]]."),
    ("But", 0, "Le but du voyage."),
]


@pytest.fixture
def graph(tmp_path: Path) -> Iterator[WikiGraph]:
    write_dump(tmp_path / "a.xml.bz2", PAGES)
    build_part(tmp_path / "a.xml.bz2", tmp_path / "part00.sqlite")
    join_parts([tmp_path / "part00.sqlite"], tmp_path)
    graph = WikiGraph(tmp_path)
    yield graph
    graph.close()
