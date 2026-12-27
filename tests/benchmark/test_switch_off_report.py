"""Each switch-off is compared with the same tasks crawled with the LLM on all the way."""

import json
from pathlib import Path
from typing import Any

import pytest

from crawlviz.benchmark.switch_off_report import (
    RELEVANT_PAGES,
    Crawl,
    difference,
    load_crawls,
    main,
    report,
)


def _run(task: str, arm: str, relevant: int, **other: Any) -> dict[str, Any]:
    quality = {"best_first": 0.5, "focus": 0.1, "wasted_steps": 1.0}
    return {
        "task": {"name": task, "topic": f"topic {task}"},
        "arm": arm,
        "space": "bootstrapped",
        "budget": 50,
        "valid": True,
        "visited_steps": [0] * relevant + [2, -1],
        "choices": [{"quality": quality}],
        "growth": [{"space_size": 21}, {"space_size": 33}],
        "space_entries": [{}] * 33,
        "input_tokens": 700,
        "output_tokens": 300,
        **other,
    }


def _save(folder: Path, runs: list[dict[str, Any]]) -> Path:
    (folder / "runs").mkdir()
    for number, run in enumerate(runs):
        (folder / "runs" / f"{number}.json").write_text(json.dumps(run), "utf-8")
    return folder


def test_a_run_says_when_the_llm_was_to_go_and_what_the_space_had_learned() -> None:
    crawl = Crawl.of(_run("a", "cascade_path@10", 3))
    assert (crawl.arm, crawl.asked_to_learn) == ("cascade_path", 10)
    assert (crawl.learned, crawl.tokens) == (12, 1000)
    assert crawl.outcomes[RELEVANT_PAGES] == 3
    assert Crawl.of(_run("a", "cascade_path", 3)).asked_to_learn is None


def test_off_from_the_start_is_not_taken_for_never() -> None:
    assert Crawl.of(_run("a", "cascade_path@0", 3)).asked_to_learn == 0


def test_only_tasks_crawled_both_ways_are_compared() -> None:
    switched = [
        Crawl.of(_run("a", "cascade_path@10", 3)),
        Crawl.of(_run("b", "cascade_path@10", 9)),
    ]
    never = [Crawl.of(_run("a", "cascade_path", 5)), Crawl.of(_run("c", "cascade_path", 50))]
    assert difference(switched, never, RELEVANT_PAGES) == [-2.0]


def test_the_report_has_a_row_per_switch_off_and_never_last() -> None:
    runs = [
        _run("a", arm, 3) for arm in ("cascade_path", "cascade_path@40", "cascade_path@0", "bfs")
    ]
    lines = report(map(Crawl.of, runs)).splitlines()
    assert lines[1] == "cascade_path | bootstrapped"
    assert [line.split()[0] for line in lines[3:]] == ["0", "40", "never"]


def test_a_switch_off_without_its_full_run_is_still_shown() -> None:
    assert report([Crawl.of(_run("a", "cascade_path@0", 3))]).splitlines()[-1].split()[0] == "0"


def test_invalid_runs_are_named_and_left_out(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    runs = [_run("a", "cascade_path@0", 3), _run("b", "cascade_path@0", 9, valid=False)]
    monkeypatch.setattr("sys.argv", ["switch_off_report", str(_save(tmp_path, runs))])
    main()
    shown = capsys.readouterr().out
    assert "left out, not a valid run with choices: 1.json" in shown
    assert "3.00" in shown and "6.00" not in shown


def test_a_folder_without_runs_is_refused(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError, match="no runs in"):
        load_crawls(tmp_path)


def test_runs_of_two_budgets_are_refused(tmp_path: Path) -> None:
    runs = [_run("a", "cascade_path", 3), _run("a", "cascade_path@0", 3, budget=100)]
    with pytest.raises(ValueError, match="different budgets"):
        load_crawls(_save(tmp_path, runs))
