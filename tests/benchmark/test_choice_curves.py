"""Choices become blocks, topics are the unit that is drawn again, and the control is checked."""

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from crawlviz.benchmark.choice_curves import (
    OWN_CRAWL,
    Block,
    ControlGap,
    Point,
    control_gaps,
    curve,
    load_points,
    meeting_point,
    report,
    resampled_interval,
)

TASKS = [("a", "a-d3"), ("a", "a-d10"), ("b", "b-d3")]


def _point(space: str, fetch: int, best_first: float, **other: Any) -> Point:
    point = Point(
        view=OWN_CRAWL,
        level=3,
        topic="a",
        task="a-d3",
        arm="cascade_path",
        space=space,
        fetch=fetch,
        space_size=20 if space == "bootstrapped" else 1,
        tokens=None,
        quality={"best_first": best_first},
        chance={"best_first": 0.25},
    )
    return replace(point, **other)


def _block(start: int, bootstrapped: float, cold: float) -> Block:
    return Block(start, 1, 1, bootstrapped, cold, 0.1, None, (20.0, 1.0))


def test_the_first_ten_choices_are_one_block() -> None:
    points = [_point("bootstrapped", fetch, float(fetch <= 10)) for fetch in range(1, 21)]
    points += [_point("cold", fetch, 0.0) for fetch in range(1, 21)]
    first, second = curve(points, "best_first")
    assert (first.start, first.bootstrapped, first.cold, first.chance) == (0, 1.0, 0.0, 0.25)
    assert (second.start, second.bootstrapped) == (10, 0.0)
    assert first.space_sizes == (20.0, 1.0)


def test_each_topic_weighs_the_same_however_many_tasks_and_choices_it_has() -> None:
    points = [_point("cold", 1, 0.0, topic=topic, task=task) for topic, task in TASKS]
    points += [
        _point("bootstrapped", fetch, float(topic == "a"), topic=topic, task=task)
        for topic, task in TASKS
        for fetch in (range(1, 9) if topic == "a" else [1])
    ]
    (block,) = curve(points, "best_first")
    assert (block.topics, block.tasks) == (2, 3)
    assert block.bootstrapped == 0.5


def test_a_task_that_ended_early_in_one_space_leaves_that_block() -> None:
    points = [_point("bootstrapped", 1, 1.0), _point("cold", 1, 1.0)]
    points += [_point("bootstrapped", 11, 1.0)]
    assert [block.start for block in curve(points, "best_first")] == [0]


def test_tokens_are_an_axis_only_where_they_are_known() -> None:
    points = [_point("bootstrapped", 1, 1.0, tokens=26_000), _point("cold", 9, 0.0, tokens=49_999)]
    assert [block.start for block in curve(points, "best_first", "tokens")] == [25_000]
    unknown = [_point("bootstrapped", 1, 1.0), _point("cold", 1, 0.0)]
    assert curve(unknown, "best_first", "tokens") == []


def test_the_interval_is_over_topics_and_needs_enough_of_them() -> None:
    assert resampled_interval([0.1, 0.2, 0.3]) is None
    assert resampled_interval([0.2] * 4) == pytest.approx((0.2, 0.2))
    interval = resampled_interval([0.0, 0.0, 1.0, 1.0])
    assert interval == resampled_interval([0.0, 0.0, 1.0, 1.0])
    assert interval is not None and interval[0] < 0.5 < interval[1]


def test_curves_meet_where_bootstrapping_stops_being_ahead_for_good() -> None:
    ahead, level, ahead_again = _block(0, 0.9, 0.5), _block(10, 0.6, 0.6), _block(20, 0.9, 0.5)
    behind = _block(30, 0.4, 0.6)
    assert meeting_point([ahead, level, ahead_again, behind], "best_first") == 30
    assert meeting_point([ahead, level], "best_first") == 10
    assert meeting_point([_block(0, 0.5, 0.5), behind], "best_first") == 0
    assert meeting_point([level, ahead_again], "best_first") is None
    # Fewer wasted steps are better, so there the lower curve is ahead.
    assert meeting_point([ahead], "wasted_steps") == 0
    assert meeting_point([behind], "wasted_steps") is None


def test_the_control_counts_every_choice_that_differs_and_says_by_how_much() -> None:
    points = [
        _point(space, fetch, 1.0, arm="llm_only_path")
        for space in ("bootstrapped", "cold")
        for fetch in (1, 2)
    ]
    assert control_gaps(points) == {OWN_CRAWL: ControlGap(0, 2, 0.0)}
    points += [_point("bootstrapped", 3, 0.75, arm="llm_only_path")]
    alone = control_gaps(points)[OWN_CRAWL]  # only one crawl got this far
    assert (alone.differ, alone.choices, alone.largest) == (1, 3, float("inf"))
    points += [_point("cold", 3, 0.5, arm="llm_only_path")]
    assert control_gaps(points) == {OWN_CRAWL: ControlGap(1, 3, 0.25)}


def test_invalid_runs_are_named_and_left_out(tmp_path: Path) -> None:
    quality = {"best_first": 1.0, "focus": 1.0, "wasted_steps": 0.0}
    run = {
        "valid": True,
        "start_steps": 3,
        "task": {"topic": "a", "name": "a-d3"},
        "arm": "cascade_path",
        "growth": [{"fetch": 1, "space_size": 21, "tokens": 900}],
        "choices": [{"fetch": 1, "quality": quality, "chance": quality}],
    }
    same = {
        "valid": True,
        "start_steps": 3,
        "task": {"topic": "a", "name": "a-d3"},
        "driver": "bfs",
        "chances": [{"fetch": 1, "quality": quality}],
        "rankings": [
            {
                "arm": "no_llm",
                "space": "cold",
                "choices": [
                    {"fetch": 1, "space_size": 1, "rescored": quality, "as_queued": quality}
                ],
            }
        ],
    }
    for folder, name, content in (
        ("runs", "a-d3__cascade_path__5", run | {"space": "bootstrapped"}),
        ("runs", "a-d3__cascade_path__cold__5", run | {"space": "cold"}),
        ("runs", "a-d3__no_llm__cold__5", run | {"space": "cold", "valid": False}),
        ("same-links", "a-d3__bfs__5", same),
    ):
        (tmp_path / folder).mkdir(exist_ok=True)
        (tmp_path / folder / f"{name}.json").write_text(json.dumps(content))
    points, invalid = load_points(tmp_path)
    assert invalid == ["runs/a-d3__no_llm__cold__5.json"]
    assert {point.view for point in points} == {
        OWN_CRAWL,
        "bfs drives, rescored",
        "bfs drives, as queued",
    }
    text = report(points, "best_first", "pages")
    assert "own crawl | 3 steps away | cascade_path | best_first | bootstrapped not ahead" in text

    again = tmp_path / "runs" / "a-d3__cascade_path__9.json"
    again.write_text(json.dumps(run | {"space": "bootstrapped"}))
    with pytest.raises(ValueError, match="repeats a run"):
        load_points(tmp_path)
