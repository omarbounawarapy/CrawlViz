"""The same links are ranked by one space at several sizes, so only the space can matter."""

import asyncio
import json
from pathlib import Path
from typing import Any

import pytest

from crawlviz.benchmark.graph import BASE_URL
from crawlviz.benchmark.space_start import COLD
from crawlviz.benchmark.wiki_questions import LinkOption, RankingQuestion
from crawlviz.benchmark.wiki_space_growth_study import (
    OTHER_TOPIC,
    OWN,
    GrownSpace,
    copies,
    load_spaces,
    report,
    run_study,
    stranger_to,
)
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine

MEASURE = "best_first"


def _entries(*texts: str) -> list[dict[str, Any]]:
    return [{"type": "expansion", "text": text} for text in texts]


def _run(topic: str, learned: list[str], **changes: Any) -> dict[str, Any]:
    return {
        "task": {"topic": topic},
        "space": COLD,
        "valid": True,
        "visited": ["start"],
        "growth": [{"space_size": 1}],
        "space_entries": _entries(topic, *learned),
    } | changes


def _question(topic: str, page: str, best: str, worst: str) -> RankingQuestion:
    options = [
        LinkOption(f"{BASE_URL}/{steps}", anchor, anchor, steps)
        for steps, anchor in enumerate((best, worst))
    ]
    return RankingQuestion(topic, page, f"{BASE_URL}/{page}", "A page about a journey.", 1, options)


def _space(topic: str, learned: list[str]) -> GrownSpace:
    return GrownSpace.of(topic, _run(topic, learned))


def test_a_space_is_cut_back_to_each_size_it_reached() -> None:
    space, stranger = _space("whales", ["a", "b", "c"]), _space("bridges", ["x"])
    texts = {
        (source, size): [entry.text for entry in entries]
        for source, size, entries in copies(space, stranger, sizes=(0, 1, 2, 4))
    }
    assert texts == {
        (OWN, 0): ["whales"],
        (OWN, 1): ["whales", "a"],
        (OWN, 2): ["whales", "a", "b"],
        (OTHER_TOPIC, 0): ["whales"],
        (OTHER_TOPIC, 1): ["whales", "x"],
    }


def test_a_start_description_is_embedded_but_adds_no_words_to_the_topic() -> None:
    """A crawl's space keeps no text for the descriptions it starts with."""
    seeds: list[dict[str, Any]] = [{"type": "seed"}, {"type": "seed"}]
    run = _run("whales", ["a"], space_entries=[*seeds, *_entries("whales", "a")])
    described = run | {"start_descriptions": ["harpoon", "ship"], "growth": [{"space_size": 3}]}

    space = GrownSpace.of("whales", described)

    assert [entry.text for entry in space.start] == ["harpoon", "ship", "whales"]
    assert [entry.metadata for entry in space.start] == [*seeds, *_entries("whales")]
    with pytest.raises(ValueError, match="2 entries of the space have no text"):
        GrownSpace.of("whales", run)


def test_the_stranger_is_another_topic_that_started_the_same_way() -> None:
    whales, bridges = _space("whales", ["a"]), _space("bridges", ["x"])
    towers = _space("towers", ["y", "z"])
    assert stranger_to(whales, [whales, bridges, towers]) == towers
    assert stranger_to(whales, [whales]) is None


def test_only_valid_runs_whose_space_grew_are_read(tmp_path: Path) -> None:
    runs = {
        "grew": _run("whales", ["a"]),
        "still": _run("whales", []),
        "broken": _run("whales", ["a"], valid=False),
    }
    for name, run in runs.items():
        (tmp_path / f"{name}.json").write_text(json.dumps(run), "utf-8")
    assert [space.run for space in load_spaces(tmp_path)] == ["grew"]


def test_what_a_crawl_learned_lifts_the_right_link(tmp_path: Path) -> None:
    """The topic's words are in neither link; the learned description names the better one."""
    learned = ["sperm harpoon ship"] * 10
    spaces = [_space("whales", learned), _space("bridges", ["granite arch pillar"] * 10)]
    questions = [_question("whales", "sea", "sperm harpoon ship", "granite arch pillar")]
    out = tmp_path / "answers.jsonl"
    records = asyncio.run(run_study(questions, spaces, HashingEmbeddingEngine(), out))
    assert [json.loads(line) for line in out.read_text("utf-8").splitlines()] == records
    found = {(record["source"], record["added"]): record["quality"] for record in records}
    assert found[OWN, 10][MEASURE] == 1
    assert found[OTHER_TOPIC, 10][MEASURE] == 0
    assert found[OWN, 0] == found[OTHER_TOPIC, 0]
    assert not any(record["page_was_read"] for record in records)


def test_the_report_sets_each_size_beside_the_start_and_the_other_topic() -> None:
    def record(topic: str, source: str, added: int, value: float) -> dict[str, Any]:
        return {
            "topic": topic,
            "space": COLD,
            "source": source,
            "added": added,
            "quality": {MEASURE: value},
            "chance": {MEASURE: 0.25},
        }

    # Only the first topic reached 10, so the second must not count in the gain.
    records = [
        record("whales", OWN, 0, 0.5),
        record("bridges", OWN, 0, 0.0),
        record("whales", OWN, 10, 0.75),
        record("whales", OTHER_TOPIC, 10, 0.25),
    ]
    row = report(records, MEASURE).splitlines()[-1].split()
    assert row == ["10", "1", "1", "0.75", "0.25", "0.25", "+0.25", "+0.25", "+0.50"]
