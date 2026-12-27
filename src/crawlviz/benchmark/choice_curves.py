"""How well each arm chooses as a crawl goes on, from a bootstrapped and from a cold space.

    python -m crawlviz.benchmark.choice_curves OUT_DIR [--measure focus] [--axis tokens]

Reads the runs of ``wiki_crawl_study`` (each arm's own crawl) and of ``wiki_same_links_study``
(every arm on the links of one driving crawl). Choices are averaged over blocks of a crawl, then
over the tasks of a topic, then over topics. The interval of a difference comes from drawing
whole topics again: the pages of a crawl depend on each other, and so do crawls for one topic.
"""

import argparse
import json
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from crawlviz.benchmark.space_start import BOOTSTRAPPED, COLD, SPACES

MEASURES = ("best_first", "focus", "wasted_steps")
LOWER_IS_BETTER = frozenset({"wasted_steps"})
# What a block spans, by what a crawl's progress is counted in.
BLOCK_WIDTHS = {"pages": 10, "tokens": 25_000}
ALL_LEVELS = 0
# The arm whose choices never read the space (``wiki_crawl_study.CASCADE_ARMS``).
CONTROL_ARM = "llm_only_path"
OWN_CRAWL = "own crawl"
RESAMPLES = 10_000
RESAMPLING_SEED = 20261225
INTERVAL_PERCENTILES = (2.5, 97.5)
# Fewer topics than this give an interval that says little more than their range.
FEWEST_TOPICS_FOR_AN_INTERVAL = 4
# The two curves have met once bootstrapping is ahead by no more than this.
MEETING_MARGIN = 0.05

Json = dict[str, Any]  # Any: one run's JSON object


@dataclass(frozen=True)
class Point:
    """One choice of one arm with one space."""

    view: str
    level: int  # true steps from the start page to the topic
    topic: str
    task: str
    arm: str
    space: str
    fetch: int  # 1 for the first page chosen from the frontier
    space_size: int
    tokens: int | None  # used before this fetch; None where the arms share their answers
    quality: dict[str, float]
    chance: dict[str, float]


def own_crawl_points(run: Json) -> list[Point]:
    growth = {point["fetch"]: point for point in run["growth"]}
    return [
        Point(
            OWN_CRAWL,
            run["start_steps"],
            run["task"]["topic"],
            run["task"]["name"],
            run["arm"],
            run["space"],
            choice["fetch"],
            growth[choice["fetch"]]["space_size"],
            growth[choice["fetch"]]["tokens"],
            choice["quality"],
            choice["chance"],
        )
        for choice in run["choices"]
    ]


def same_links_points(run: Json) -> list[Point]:
    """Two views: with every waiting link scored by the space of the moment, and as queued."""
    chances = {chance["fetch"]: chance["quality"] for chance in run["chances"]}
    return [
        Point(
            f"{run['driver']} drives, {scored.replace('_', ' ')}",
            run["start_steps"],
            run["task"]["topic"],
            run["task"]["name"],
            ranking["arm"],
            ranking["space"],
            choice["fetch"],
            choice["space_size"],
            None,
            choice[scored],
            chances[choice["fetch"]],
        )
        for scored in ("rescored", "as_queued")
        for ranking in run["rankings"]
        for choice in ranking["choices"]
    ]


def load_points(out_dir: Path) -> tuple[list[Point], list[str]]:
    """The choices of every valid run, and the names of the runs left out as invalid.

    Raises:
        ValueError: If a run is there twice, with two budgets: it would count double.
    """
    points: list[Point] = []
    invalid = []
    read: set[tuple[str, ...]] = set()
    for folder, points_of in (("runs", own_crawl_points), ("same-links", same_links_points)):
        for file in sorted((out_dir / folder).glob("*.json")):
            run = json.loads(file.read_text("utf-8"))
            key = (folder, run["task"]["name"], *file.name.split("__")[1:-1])
            if key in read:
                raise ValueError(f"{file} repeats a run made with another budget; keep one")
            read.add(key)
            if run["valid"]:
                points += points_of(run)
            else:
                invalid.append(f"{folder}/{file.name}")
    return points, invalid


def _mean_by_topic(values: Iterable[tuple[str, str, float]]) -> dict[str, float]:
    """Mean over the tasks of each topic, from (topic, task, value) of each choice."""
    by_task: dict[tuple[str, str], list[float]] = defaultdict(list)
    for topic, task, value in values:
        by_task[topic, task].append(value)
    by_topic: dict[str, list[float]] = defaultdict(list)
    for (topic, _), choices in by_task.items():
        by_topic[topic].append(float(np.mean(choices)))
    return {topic: float(np.mean(tasks)) for topic, tasks in by_topic.items()}


def resampled_interval(values: Sequence[float]) -> tuple[float, float] | None:
    """Where the mean of the topics lies when whole topics are drawn again."""
    if len(values) < FEWEST_TOPICS_FOR_AN_INTERVAL:
        return None
    draws = np.random.default_rng(RESAMPLING_SEED).choice(values, (RESAMPLES, len(values)))
    low, high = np.percentile(draws.mean(axis=1), INTERVAL_PERCENTILES)
    return float(low), float(high)


@dataclass(frozen=True)
class Block:
    """One stretch of the two curves, over the tasks that have choices in it in both."""

    start: int  # pages or tokens before it
    topics: int
    tasks: int
    bootstrapped: float
    cold: float
    chance: float
    interval: tuple[float, float] | None  # of bootstrapped minus cold
    space_sizes: tuple[float, float]  # bootstrapped, cold

    @property
    def difference(self) -> float:
        return self.bootstrapped - self.cold


def _block(start: int, points: Sequence[Point], measure: str) -> Block | None:
    spaces = {
        space: [point for point in points if point.space == space] for space in (BOOTSTRAPPED, COLD)
    }
    both = set.intersection(*({point.task for point in some} for some in spaces.values()))
    if not both:
        return None
    paired = {
        space: [point for point in some if point.task in both] for space, some in spaces.items()
    }
    means = {
        space: _mean_by_topic((p.topic, p.task, p.quality[measure]) for p in some)
        for space, some in paired.items()
    }
    chance = _mean_by_topic(
        (p.topic, p.task, p.chance[measure]) for some in paired.values() for p in some
    )
    warm, cold = means[BOOTSTRAPPED], means[COLD]
    sizes = [
        float(np.mean([p.space_size for p in paired[space]])) for space in (BOOTSTRAPPED, COLD)
    ]
    return Block(
        start,
        len(warm),
        len(both),
        float(np.mean(list(warm.values()))),
        float(np.mean(list(cold.values()))),
        float(np.mean(list(chance.values()))),
        resampled_interval([warm[topic] - cold[topic] for topic in warm]),
        (sizes[0], sizes[1]),
    )


def curve(points: Iterable[Point], measure: str, axis: str = "pages") -> list[Block]:
    """The blocks of one arm in one view. Blocks without a task that has both spaces are left
    out, and so are points that do not know their place on the axis."""
    width = BLOCK_WIDTHS[axis]
    blocks: dict[int, list[Point]] = defaultdict(list)
    for point in points:
        place = point.fetch - 1 if axis == "pages" else point.tokens
        if place is not None:
            blocks[place // width].append(point)
    found = (_block(number * width, blocks[number], measure) for number in sorted(blocks))
    return [block for block in found if block is not None]


def meeting_point(blocks: Sequence[Block], measure: str) -> int | None:
    """Where the first block starts from which bootstrapping stays ahead by no more than
    ``MEETING_MARGIN``; None when it is still ahead in the last one. 0 means never ahead."""
    sign = -1 if measure in LOWER_IS_BETTER else 1
    met = None
    for block in reversed(blocks):
        if sign * block.difference > MEETING_MARGIN:
            break
        met = block.start
    return met


@dataclass(frozen=True)
class ControlGap:
    """How far the control arm's two spaces chose apart in one view."""

    differ: int
    choices: int
    largest: float  # difference in any measure; infinite where only one space has the choice


def _gap(qualities: dict[str, dict[str, float]]) -> float:
    if len(qualities) < len(SPACES):
        return float("inf")
    one, other = (qualities[space] for space in SPACES)
    return max(abs(one[measure] - other[measure]) for measure in one)


def control_gaps(points: Iterable[Point]) -> dict[str, ControlGap]:
    """Per view, whether the control arm chose the same with either space.

    Any gap has to be explained before the other arms are read. A tiny one comes from links the
    LLM left out of its answer: they are ranked by the embeddings, which do read the space.
    """
    found: dict[tuple[str, str, int], dict[str, dict[str, float]]] = defaultdict(dict)
    for point in points:
        if point.arm == CONTROL_ARM:
            found[point.view, point.task, point.fetch][point.space] = point.quality
    by_view: dict[str, list[float]] = defaultdict(list)
    for (view, _, _), qualities in found.items():
        by_view[view].append(_gap(qualities))
    return {
        view: ControlGap(sum(gap > 0 for gap in gaps), len(gaps), max(gaps))
        for view, gaps in by_view.items()
    }


def _row(block: Block) -> str:
    interval = (
        "[{:+.2f}, {:+.2f}]".format(*block.interval) if block.interval else "(too few topics)"
    )
    return (
        f"{block.start:>8} {block.topics:>6} {block.tasks:>5} {block.bootstrapped:>12.2f} "
        f"{block.cold:>6.2f} {block.chance:>6.2f} {block.difference:>+6.2f} {interval:<16} "
        f"{block.space_sizes[0]:>5.0f} / {block.space_sizes[1]:.0f}"
    )


def _meeting(met: int | None, axis: str) -> str:
    if met is None:
        return "bootstrapped still ahead at the end"
    return f"met from {met} {axis}" if met else "bootstrapped not ahead"


def report(points: Sequence[Point], measure: str, axis: str) -> str:
    """One table per view, distance level and arm; level 0 is all levels together."""
    groups: dict[tuple[str, int, str], list[Point]] = defaultdict(list)
    for point in points:
        for level in (ALL_LEVELS, point.level):
            groups[point.view, level, point.arm].append(point)
    lines = [
        f"control, {view}: {gap.differ} of {gap.choices} choices differ between the spaces, "
        f"by at most {gap.largest:.2g}"
        for view, gap in control_gaps(points).items()
    ]
    for (view, level, arm), some in sorted(groups.items()):
        blocks = curve(some, measure, axis)
        if not blocks:
            continue
        met = meeting_point(blocks, measure)
        distance = "all levels" if level == ALL_LEVELS else f"{level} steps away"
        lines += [
            "",
            f"{view} | {distance} | {arm} | {measure} | " + _meeting(met, axis),
            f"{axis:>8} topics tasks bootstrapped   cold chance   diff "
            f"{'95% of topics':<16} space sizes",
            *map(_row, blocks),
        ]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Best choice over time, by how the space starts.")
    parser.add_argument("out_dir", type=Path)
    parser.add_argument("--measure", choices=MEASURES, default=MEASURES[0])
    parser.add_argument("--axis", choices=tuple(BLOCK_WIDTHS), default="pages")
    args = parser.parse_args()
    points, invalid = load_points(args.out_dir)
    print(report(points, args.measure, args.axis))
    for name in invalid:
        print(f"left out, not a valid run: {name}")


if __name__ == "__main__":
    main()
