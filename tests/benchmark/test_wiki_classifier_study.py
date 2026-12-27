"""The classifier learns from what the LLM had said by then, and from nothing later."""

import asyncio
import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from crawlviz.benchmark.graph import BASE_URL
from crawlviz.benchmark.space_start import COLD
from crawlviz.benchmark.wiki_classifier_study import (
    CHANCE,
    CLASSIFIER,
    GROWN_SPACE,
    METHODS,
    OTHER_CLASSIFIER,
    WITHIN_ANSWER,
    Answer,
    Judged,
    LinkClassifier,
    centred,
    features,
    load_answers,
    read_by,
    report,
    run_study,
)
from crawlviz.benchmark.wiki_questions import LinkOption, RankingQuestion
from crawlviz.benchmark.wiki_space_growth_study import GrownSpace, load_spaces
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.shared import Link

GOOD, BAD = "whale harpoon", "tax form"


def _answer(learned: int, *judged: tuple[str, float]) -> dict[str, Any]:
    links = [
        {"url": f"{BASE_URL}/{learned}-{n}", "anchor": anchor, "context": anchor, "score": score}
        for n, (anchor, score) in enumerate(judged)
    ]
    return {"learned": learned, "links": links}


def _run(topic: str, good: str, bad: str) -> dict[str, Any]:
    texts = [topic, *(f"{good} {n}" for n in range(10))]
    return {
        "task": {"topic": topic},
        "space": COLD,
        "valid": True,
        "visited": ["start"],
        "growth": [{"space_size": 1}],
        "space_entries": [{"type": "expansion", "text": text} for text in texts],
        "answers": [_answer(10, *[(good, 90.0), (bad, 5.0)] * 4)],
    }


def _question(topic: str, best: str, worst: str) -> RankingQuestion:
    options = [
        LinkOption(f"{BASE_URL}/{steps}", anchor, anchor, steps)
        for steps, anchor in enumerate((best, worst))
    ]
    return RankingQuestion(topic, "page", f"{BASE_URL}/page", "A page.", 1, options)


def _judged(name: str) -> Judged:
    return Judged(Link(name, name, name), 50.0)


def test_only_answers_given_by_then_are_read() -> None:
    answers = [Answer(0, [_judged("a")]), Answer(12, [_judged("b")]), Answer(30, [_judged("c")])]
    read = {
        size: [one.judged[0].link.url for one in read_by(answers, size)] for size in (0, 10, 12, 20)
    }
    assert read == {0: [], 10: ["a", "b"], 12: ["a", "b"], 20: ["a", "b", "c"]}


def test_a_missing_text_is_a_zero_vector() -> None:
    vectors = {"[URL]u [ANCHOR] [CTX]": np.ones(2)}
    assert features([Link("u", "", "")], vectors, 2).tolist() == [[0, 0, 1, 1, 0, 0]]


def test_the_classifier_ranks_as_it_was_taught() -> None:
    inputs = np.array([[1.0, 0.0], [0.0, 1.0]] * 5)
    scores = LinkClassifier(inputs, np.array([90.0, 5.0] * 5)).scores(np.eye(2))
    assert scores[0] > scores[1]


def test_only_differences_inside_an_answer_are_left() -> None:
    assert centred(np.array([1.0, 3.0, 50.0, 70.0, 9.0]), [2, 2, 1]).tolist() == [-1, 1, -10, 10, 0]


def test_a_page_with_high_scores_does_not_teach_what_its_links_share() -> None:
    """The second feature marks the page all scores are high on; the first the better link."""
    inputs = np.array([[1.0, 0.0], [0.0, 0.0], [1.0, 1.0], [0.0, 1.0]] * 3)
    scores = np.array([20.0, 0.0, 100.0, 80.0] * 3)
    lengths = [2] * 6
    page_only, link_only = np.array([[0.0, 1.0]]), np.array([[1.0, 0.0]])
    plain = LinkClassifier(inputs, scores)
    within = LinkClassifier(centred(inputs, lengths), centred(scores, lengths))
    assert plain.scores(page_only) > plain.scores(link_only)
    assert within.scores(link_only) > within.scores(page_only)


def _study(folder: Path) -> list[dict[str, Any]]:
    runs = {"a": _run("whales", GOOD, BAD), "b": _run("taxes", BAD, GOOD)}
    for name, run in runs.items():
        (folder / f"{name}.json").write_text(json.dumps(run), "utf-8")
    spaces: list[GrownSpace] = load_spaces(folder)
    answers = {space.run: load_answers(folder, space.run) for space in spaces}
    questions = [_question("whales", GOOD, BAD), _question("taxes", BAD, GOOD)]
    engine = HashingEmbeddingEngine()
    return asyncio.run(run_study(questions, spaces, answers, engine, folder / "out.jsonl"))


def test_a_classifier_of_the_other_topic_prefers_the_wrong_links(tmp_path: Path) -> None:
    records = _study(tmp_path)
    best_first = {
        name: [r["quality"]["best_first"] for r in records if r["method"] == name]
        for name in (*METHODS, CHANCE)
    }
    assert best_first[CLASSIFIER] == [1.0, 1.0]
    assert best_first[WITHIN_ANSWER] == [1.0, 1.0]
    assert best_first[OTHER_CLASSIFIER] == [0.0, 0.0]
    assert best_first[CHANCE] == [0.5, 0.5]
    assert len((tmp_path / "out.jsonl").read_text("utf-8").splitlines()) == len(records)


@pytest.mark.parametrize("name", [CLASSIFIER, GROWN_SPACE])
def test_the_report_names_each_method(tmp_path: Path, name: str) -> None:
    shown = report(_study(tmp_path), "best_first")
    assert name in shown
    assert "1.00  " in shown
