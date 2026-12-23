"""A benchmark run crawls the offline Wikipedia as it would crawl a web site."""

import asyncio
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import unquote

import aiohttp
import numpy as np
import pytest

from crawlviz.benchmark.runner import run_policy
from crawlviz.benchmark.wiki_dump import build_part, join_parts
from crawlviz.benchmark.wiki_graph import WikiGraph
from crawlviz.benchmark.wiki_site import WikiSite
from tests.benchmark.test_wiki_dump import write_dump

PAGES = [
    ("Trou noir", 0, "Un [[trou noir]] attire l'[[étoile|astre]], [[AC/DC]] et [[Absent]]."),
    ("Étoile", 0, "Une étoile brille. [[Tunis (ville)|Tunis]]"),
    ("AC/DC", 0, "Groupe. [[Astre]]"),
    ("Tunis", 0, "Capitale. [[Trou noir]]"),
    ("Astre", 0, "#REDIRECTION [[Étoile]]"),
    ("Tunis (ville)", 0, "#REDIRECTION [[Tunis]]"),
]


@pytest.fixture
def graph(tmp_path: Path) -> Iterator[WikiGraph]:
    write_dump(tmp_path / "a.xml.bz2", PAGES)
    build_part(tmp_path / "a.xml.bz2", tmp_path / "part00.sqlite")
    join_parts([tmp_path / "part00.sqlite"], tmp_path)
    graph = WikiGraph(tmp_path)
    yield graph
    graph.close()


def site(graph: WikiGraph, **kwargs: object) -> WikiSite:
    start, goal = graph.find("Trou noir"), graph.find("Tunis")
    return WikiSite(graph, start, "Tunis", {goal: 2}, **kwargs)  # type: ignore[arg-type]


def test_links_lead_straight_to_articles_that_exist(graph: WikiGraph) -> None:
    page = site(graph).page(graph.find("Trou noir"))
    assert "Un trou noir attire" in page  # a link to the page itself says nothing
    assert '<a href="/wiki/%C3%89toile">astre</a>' in page
    assert '<a href="/wiki/AC%2FDC">AC/DC</a>' in page
    assert "et Absent." in page
    assert '<a href="/wiki/Tunis">Tunis</a>' in site(graph).page(graph.find("Étoile"))


def test_a_run_reaches_every_article_under_one_address(graph: WikiGraph) -> None:
    result = asyncio.run(run_policy(site(graph), "bfs", budget=4))
    assert sorted(unquote(name) for name in result.visited) == [
        "wiki/AC/DC",
        "wiki/Trou_noir",
        "wiki/Tunis",
        "wiki/Étoile",
    ]
    assert result.labels[result.visited.index("wiki/Tunis")] == 2
    assert sum(result.labels) == 2
    assert result.health.problems == []
    assert result.absent_page_hits == 0


def test_closed_articles_are_not_there(graph: WikiGraph) -> None:
    closed = site(graph, closed={graph.find("Étoile")})
    assert "l'astre" in closed.page(graph.find("Trou noir"))
    with pytest.raises(aiohttp.ClientResponseError, match="Not Found"):
        asyncio.run(closed.fetcher().emit_request({"url": "https://frozen.test/wiki/%C3%89toile"}))


def test_a_closed_link_is_plain_text_and_its_article_stays(graph: WikiGraph) -> None:
    start, star = graph.find("Trou noir"), graph.find("Étoile")
    is_open = np.ones(len(graph.targets), dtype=bool)
    is_open[int(graph.offsets[start]) + graph.links(start).tolist().index(star)] = False
    thinned = site(graph, is_open=is_open)
    assert "l'astre" in thinned.page(start)
    assert "AC%2FDC" in thinned.page(start)
    assert '<a href="/wiki/%C3%89toile">Astre</a>' in thinned.page(graph.find("AC/DC"))
