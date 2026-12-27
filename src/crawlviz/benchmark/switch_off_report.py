"""What a crawl loses, and what it saves, when the LLM is switched off part way.

    python -m crawlviz.benchmark.switch_off_report OUT_DIR

Reads the runs of ``wiki_crawl_study --switch-off``. One table per arm and way of starting the
space: a row for each switch-off, and a last one for the LLM never switched off. Each row is
compared with that last one over the topics both have, and the interval of a difference comes
from drawing whole topics again. No loss is called acceptable here: that is for the reader.
"""

import argparse
import json
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from crawlviz.benchmark.choice_curves import MEASURES, resampled_interval

RELEVANT_PAGES = "relevant_pages"
OUTCOMES = (RELEVANT_PAGES, *MEASURES)
NEVER = None  # the LLM is not switched off

Json = dict[str, Any]  # Any: one run's JSON object


@dataclass(frozen=True)
class Crawl:
    """One run, as this report needs it.

    Attributes:
        asked_to_learn: Entries after which the LLM was to be switched off; None for never.
        learned: Entries the space had really learned at the end. It grows every few pages, so
            it can be more than was asked, or less where the crawl ended first.
        outcomes: One value per ``OUTCOMES``; the choices are averaged over the whole crawl.
    """

    topic: str
    task: str
    arm: str
    space: str
    budget: int
    asked_to_learn: int | None
    learned: int
    tokens: int
    outcomes: Mapping[str, float]

    @classmethod
    def of(cls, run: Json) -> "Crawl":
        arm, _, learned = run["arm"].partition("@")
        outcomes = {
            measure: float(np.mean([choice["quality"][measure] for choice in run["choices"]]))
            for measure in MEASURES
        }
        outcomes[RELEVANT_PAGES] = float(sum(steps == 0 for steps in run["visited_steps"]))
        return cls(
            run["task"]["topic"],
            run["task"]["name"],
            arm,
            run["space"],
            run["budget"],
            int(learned) if learned else NEVER,
            len(run["space_entries"]) - run["growth"][0]["space_size"],
            run["input_tokens"] + run["output_tokens"],
            outcomes,
        )


def load_crawls(out_dir: Path) -> tuple[list[Crawl], list[str]]:
    """The valid runs that made a choice, and the names of the others.

    Raises:
        FileNotFoundError: If there is no run to read.
        ValueError: If the runs were made with more than one budget.
    """
    files = sorted((out_dir / "runs").glob("*.json"))
    if not files:
        raise FileNotFoundError(f"no runs in {out_dir / 'runs'}; give the study's output folder")
    crawls, left_out = [], []
    for file in files:
        run = json.loads(file.read_text("utf-8"))
        if run["valid"] and run["choices"] and run["growth"]:
            crawls.append(Crawl.of(run))
        else:
            left_out.append(file.name)
    budgets = {crawl.budget for crawl in crawls}
    if len(budgets) > 1:
        raise ValueError(f"the runs have different budgets: {sorted(budgets)}")
    return crawls, left_out


def by_topic(crawls: Iterable[Crawl], value: Callable[[Crawl], float]) -> dict[str, float]:
    """The mean over the tasks of each topic."""
    values: dict[str, list[float]] = defaultdict(list)
    for crawl in crawls:
        values[crawl.topic].append(value(crawl))
    return {topic: float(np.mean(some)) for topic, some in values.items()}


def shared_tasks(some: Sequence[Crawl], others: Sequence[Crawl]) -> list[Crawl]:
    """The crawls of ``some`` whose task ``others`` have too."""
    tasks = {crawl.task for crawl in others}
    return [crawl for crawl in some if crawl.task in tasks]


def outcome_of(name: str) -> Callable[[Crawl], float]:
    return lambda crawl: crawl.outcomes[name]


def difference(row: Sequence[Crawl], never: Sequence[Crawl], outcome: str) -> list[float]:
    """Per topic, the outcome of a row minus that of the LLM never switched off."""
    value = outcome_of(outcome)
    new, old = by_topic(shared_tasks(row, never), value), by_topic(shared_tasks(never, row), value)
    return [new[topic] - old[topic] for topic in new]


def _mean(values: Mapping[str, float]) -> float:
    return float(np.mean(list(values.values())))


def _against(differences: Sequence[float]) -> str:
    if not differences:
        return "-"
    interval = resampled_interval(differences)
    spread = " [{:+.2f}, {:+.2f}]".format(*interval) if interval else ""
    return f"{np.mean(differences):+.2f}{spread}"


def _row(learned: int | None, row: Sequence[Crawl], never: Sequence[Crawl]) -> str:
    cells = [
        f"{'never' if learned is NEVER else learned:>6}",
        f"{len({crawl.topic for crawl in row}):>6}",
        f"{_mean(by_topic(row, lambda crawl: crawl.learned)):>7.0f}",
        f"{_mean(by_topic(row, lambda crawl: crawl.tokens)):>9,.0f}",
    ]
    for outcome in OUTCOMES:
        mean = _mean(by_topic(row, outcome_of(outcome)))
        against = "" if learned is NEVER else _against(difference(row, never, outcome))
        cells.append(f"{mean:>6.2f} {against:<22}")
    return "  ".join(cells).rstrip()


def report(crawls: Iterable[Crawl]) -> str:
    """The tables; arms that were never switched off have none."""
    groups: dict[tuple[str, str], dict[int | None, list[Crawl]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for crawl in crawls:
        groups[crawl.arm, crawl.space][crawl.asked_to_learn].append(crawl)
    header = "  ".join(
        [f"{'off at':>6}", "topics", "learned", f"{'tokens':>9}"]
        + [f"{outcome.replace('_', ' ') + ' (minus never)':<29}" for outcome in OUTCOMES]
    ).rstrip()
    lines = []
    for (arm, space), rows in sorted(groups.items()):
        switched = sorted(learned for learned in rows if learned is not None)
        if not switched:
            continue
        lines += ["", f"{arm} | {space}", header]
        never = rows.get(NEVER, [])
        lines += [_row(learned, rows[learned], never) for learned in switched]
        if never:
            lines.append(_row(NEVER, never, never))
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="What switching the LLM off costs and saves.")
    parser.add_argument("out_dir", type=Path)
    crawls, left_out = load_crawls(parser.parse_args().out_dir)
    print(report(crawls))
    for name in left_out:
        print(f"left out, not a valid run with choices: {name}")


if __name__ == "__main__":
    main()
