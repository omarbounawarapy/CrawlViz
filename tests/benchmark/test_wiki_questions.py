"""Questions about the links of one page, with the true way left from each link."""

from collections.abc import Iterator
from pathlib import Path

import numpy as np
import pytest

from crawlviz.benchmark.wiki_dump import build_part, join_parts
from crawlviz.benchmark.wiki_graph import WikiGraph
from crawlviz.benchmark.wiki_questions import (
    MOST_LINKS,
    draw_questions,
    load_questions,
    save_questions,
)
from crawlviz.benchmark.wiki_site import WikiSite
from tests.benchmark.test_wiki_dump import write_dump

MANY = [f"Page {i}" for i in range(MOST_LINKS + 5)]
PAGES = [
    ("Départ", 0, "Le [[Pont]] mène au [[But]]. [[Pont|Encore]] [[Seul]] [[A]] [[B]] [[C]]"),
    ("Pont", 0, "Vers [[But]]."),
    ("But", 0, "Fin."),
    ("Seul", 0, "Rien."),
    *[(name, 0, "[[But]]") for name in "ABC"],
    ("Liste", 0, "[[Départ]] " + " ".join(f"[[{name}]]" for name in MANY)),
    *[(name, 0, "Rien.") for name in MANY],
]


@pytest.fixture
def graph(tmp_path: Path) -> Iterator[WikiGraph]:
    write_dump(tmp_path / "a.xml.bz2", PAGES)
    build_part(tmp_path / "a.xml.bz2", tmp_path / "part00.sqlite")
    join_parts([tmp_path / "part00.sqlite"], tmp_path)
    graph = WikiGraph(tmp_path)
    yield graph
    graph.close()


def test_a_question_holds_each_link_once_with_its_true_distance(
    graph: WikiGraph, tmp_path: Path
) -> None:
    goal = graph.find("But")
    site = WikiSite(graph, graph.find("Départ"), "le but", {goal: 2})
    steps = graph.steps_to([goal])
    questions = draw_questions(site, steps, 1, 9, np.random.default_rng(0))
    assert [question.page for question in questions] == ["Départ"]  # the others have one link
    asked = questions[0]
    assert [(o.anchor, o.steps) for o in asked.options] == [
        ("Encore", 1),  # of two links to one article, the one with the longer text
        ("But", 0),
        ("Seul", -1),
        ("A", 1),
        ("B", 1),
        ("C", 1),
    ]
    assert asked.options[1].context.startswith("Le Pont mène au But.")
    assert (asked.topic, asked.steps) == ("le but", 1)

    save_questions(tmp_path / "questions.jsonl", questions)
    assert list(load_questions(tmp_path / "questions.jsonl")) == questions


def test_a_long_page_is_asked_about_a_draw_of_its_links(graph: WikiGraph) -> None:
    goal = graph.find("But")
    site = WikiSite(graph, graph.find("Liste"), "le but", {goal: 2})
    steps = graph.steps_to([goal])
    draws = [draw_questions(site, steps, 2, 1, np.random.default_rng(seed)) for seed in range(12)]
    asked = [question for draw in draws for question in draw]
    assert asked  # a draw without the one good link leaves no choice, and is no question
    assert all(len(question.options) == MOST_LINKS for question in asked)
    assert all("Départ" in {o.anchor for o in question.options} for question in asked)
