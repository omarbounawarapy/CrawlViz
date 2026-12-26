"""Crawls the offline Wikipedia once per task and arm, and records how well each arm chose.

    python -m crawlviz.benchmark.wiki_crawl_study GRAPH_DIR TASKS OUT_DIR --embeddings FILE

``--spaces bootstrapped cold`` runs each arm twice: with the semantic space the crawler starts
with, and with one that holds only the topic (``space_start``).

``TASKS`` is a JSON list of ``CrawlTask``. Each run writes one file to ``OUT_DIR/runs``: the
pages in the order they were fetched, their true steps left, the quality of each choice among
the waiting links, the pages whose best links were dropped, and the tokens used. A run whose
file exists is skipped, and the model's answers are kept in ``OUT_DIR/llm_cache.jsonl``, so an
interrupted study goes on where it stopped.
"""

import argparse
import asyncio
import json
import logging
import tempfile
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from functools import cache, partial
from pathlib import Path
from typing import Any

import numpy as np

from crawlviz.benchmark.claude_tunnel import ClaudeTunnel
from crawlviz.benchmark.frontier_choices import FrontierLog, frontier_choices, lost_best_links
from crawlviz.benchmark.frozen_run import ExtraComponent, RunResult
from crawlviz.benchmark.llm_cache import CachedLlm
from crawlviz.benchmark.runner import run_cascade, run_policy
from crawlviz.benchmark.space_start import (
    BOOTSTRAPPED,
    SPACES,
    GrowthLog,
    WatchedSite,
    starting,
)
from crawlviz.benchmark.stored_embeddings import StoredEmbeddings
from crawlviz.benchmark.wiki_graph import UNREACHABLE, WikiGraph
from crawlviz.benchmark.wiki_rank_study import (
    EMBEDDING_MODEL,
    EXPANSION,
    MODEL,
    PATH_TASK,
    PROVIDER,
)
from crawlviz.benchmark.wiki_site import WikiSite
from crawlviz.events import LlmSender
from crawlviz.nlp import BaseEmbeddingEngine
from crawlviz.nlp.embedding_engine import SentenceTransformerEngine

logger = logging.getLogger(__name__)

BREADTH_FIRST = "bfs"
# The other arms, as settings of ``run_cascade``. ``path`` asks the LLM whether a link leads to
# the topic and not only whether it is about it. The number is the LLM's share of the priority,
# in percent; the names without one blend with the crawler's default weights.
CASCADE_ARMS: dict[str, dict[str, Any]] = {  # Any: keyword arguments
    "no_llm": {"arm": "no_llm"},
    "cascade": {"arm": "cascade"},
    "cascade_path": {"arm": "cascade", "scoring_task": PATH_TASK},
    "cascade_path_90": {"arm": "cascade", "scoring_task": PATH_TASK, "llm_weight": 0.9},
    "llm_all": {"arm": "llm_all"},
    "llm_only_path": {"arm": "llm_all", "scoring_task": PATH_TASK, "llm_weight": 1.0},
}
ARMS = (BREADTH_FIRST, *CASCADE_ARMS)
SCORING_STRATEGY = "PATHFINDING"
HARVEST_AT = (100, 200, 500)
EXTRACTION = {
    "mode": "document",
    "fields": {
        "title": {"selector": "//h1", "type": "scalar", "transform": [], "export_type": "text"},
        "paragraphs": {
            "selector": "//p[normalize-space()]",
            "type": "list",
            "transform": [],
            "export_type": "text",
        },
    },
}


@dataclass(frozen=True)
class CrawlTask:
    """Attributes:
    name: Names the result files.
    topic: What the crawl looks for, in words.
    start: Title of the start page.
    goals: Titles of the relevant pages.
    most_in_links: Links to articles with more in-links are closed; None closes nothing.
    """

    name: str
    topic: str
    start: str
    goals: list[str]
    most_in_links: int | None = None


def load_tasks(path: Path) -> list[CrawlTask]:
    return [CrawlTask(**task) for task in json.loads(path.read_text("utf-8"))]


@dataclass(frozen=True)
class Prepared:
    site: WikiSite
    steps: np.ndarray  # true steps left from each article of this site


def prepare(graph: WikiGraph, task: CrawlTask) -> Prepared:
    """The site a task crawls and its true distances, refused when no route exists."""
    goals = [graph.find(title) for title in task.goals]
    is_open = (
        None if task.most_in_links is None else graph.links_without_hubs(task.most_in_links, goals)
    )
    steps = graph.steps_to(goals, is_open)
    start = graph.find(task.start)
    if steps[start] == UNREACHABLE:
        raise ValueError(f"{task.name}: no route leads from {task.start!r} to a relevant page.")
    site = WikiSite(graph, start, task.topic, dict.fromkeys(goals, 2), is_open=is_open)
    return Prepared(site, steps)


@dataclass(frozen=True)
class Models:
    """What the cascade arms ask: the LLM and the embeddings."""

    llm: LlmSender
    engine: BaseEmbeddingEngine


@dataclass(frozen=True)
class Observers:
    """What listens to a run without changing it."""

    growth: GrowthLog
    components: Sequence[ExtraComponent]


async def crawl(
    prepared: Prepared, arm: str, budget: int, models: Models, observers: Observers
) -> RunResult:
    site = WatchedSite(prepared.site, observers.growth)
    if arm == BREADTH_FIRST:
        return await run_policy(site, arm, budget, extra_components=observers.components)
    with tempfile.TemporaryDirectory() as spaces:
        return await run_cascade(
            site,
            budget,
            0,
            models.llm,
            EXTRACTION,
            EXPANSION,
            SCORING_STRATEGY,
            (PROVIDER, MODEL),
            spaces,
            **CASCADE_ARMS[arm],
            extra_components=observers.components,
            allow_empty_topic=False,
            engine=models.engine,
            on_space=observers.growth.watch,
        )


def record(
    task: CrawlTask, prepared: Prepared, budget: int, result: RunResult, log: FrontierLog
) -> dict[str, Any]:  # Any: one JSON object
    """What the analysis needs from one run."""

    @cache
    def steps_left(page: str) -> int:
        return int(prepared.steps[prepared.site.article(page)])

    choices = frontier_choices(result.visited, log.links, steps_left)
    return {
        "task": asdict(task),
        "budget": budget,
        "valid": result.health.valid,
        "status": result.health.status,
        "problems": result.health.problems,
        "start_steps": steps_left(prepared.site.seed),
        "visited": result.visited,
        "visited_steps": [steps_left(page) for page in result.visited],
        # A run that ended early found nothing more, so every share is of the k pages allowed.
        "harvest": {k: result.found(k) / k for k in HARVEST_AT if k <= budget},
        "choices": [asdict(choice) for choice in choices],
        "lost_best_links": lost_best_links(
            result.visited, log.links, prepared.site.linked_from, steps_left
        ),
        "wall_seconds": round(result.wall_seconds, 1),
    }


@dataclass(frozen=True)
class Plan:
    """What each task is run with."""

    out_dir: Path
    budget: int = 500
    arms: Sequence[str] = ARMS
    spaces: Sequence[str] = (BOOTSTRAPPED,)

    def runs(self, task: CrawlTask) -> dict[Path, tuple[str, str]]:
        """The arm and the space of each run of a task, by the file it is written to."""
        runs = {}
        for arm in self.arms:
            for space in self.spaces:
                # Breadth first has no space, so it has one run whatever the spaces are.
                bootstrapped = arm == BREADTH_FIRST or space == BOOTSTRAPPED
                name = arm if bootstrapped else f"{arm}__{space}"
                file = self.out_dir / "runs" / f"{task.name}__{name}__{self.budget}.json"
                runs[file] = (arm, BOOTSTRAPPED if bootstrapped else space)
        return runs


def answers_file(out_dir: Path) -> Path:
    """The model's answers. Every run shares them: the same question gets the same answer."""
    return out_dir / "llm_cache.jsonl"


def tokens_used(llm: CachedLlm) -> int:
    return llm.input_tokens + llm.output_tokens


async def run_study(
    graph: WikiGraph, tasks: Sequence[CrawlTask], plan: Plan, models: Models
) -> None:
    budget = plan.budget
    (plan.out_dir / "runs").mkdir(parents=True, exist_ok=True)
    for task in tasks:
        todo = {file: run for file, run in plan.runs(task).items() if not file.exists()}
        if not todo:
            continue
        prepared = await asyncio.to_thread(prepare, graph, task)
        for file, (arm, space) in todo.items():
            llm = CachedLlm(models.llm, answers_file(plan.out_dir))
            log, growth = FrontierLog(), GrowthLog(partial(tokens_used, llm))
            asked = Models(starting(space, llm), models.engine)
            result = await crawl(prepared, arm, budget, asked, Observers(growth, [log]))
            run = record(task, prepared, budget, result, log)
            run |= {
                "arm": arm,
                "space": space,
                "growth": [asdict(point) for point in growth.points],
                "space_entries": growth.entries,
                "llm_answers": llm.hits + llm.misses,
                "input_tokens": llm.input_tokens,
                "output_tokens": llm.output_tokens,
            }
            file.write_text(json.dumps(run, ensure_ascii=False), encoding="utf-8")
            print(summary_line(run), flush=True)


def summary_line(run: dict[str, Any]) -> str:  # Any: one run's JSON object
    """One run in one line; the frontier measures are means over its choices."""
    qualities = [choice["quality"] for choice in run["choices"]]
    means = {
        measure: float(np.mean([quality[measure] for quality in qualities])) if qualities else 0.0
        for measure in ("best_first", "focus", "wasted_steps")
    }
    reached = [steps for steps in run["visited_steps"] if steps != UNREACHABLE]
    harvest = " ".join(f"@{k} {share:.3f}" for k, share in run["harvest"].items())
    return (
        f"{run['task']['name']:<32} {run['arm']:<8} {run['space']:<12} "
        f"{len(run['visited']):>4} pages, "
        f"from {run['start_steps']} to {min(reached)} steps | harvest {harvest} | "
        f"best first {means['best_first']:.2f} focus {means['focus']:.2f} "
        f"wasted {means['wasted_steps']:.2f} lost {np.mean(run['lost_best_links'] or [0]):.2f} | "
        f"{run['llm_answers']} answers"
        + ("" if run["valid"] else f" | INVALID: {'; '.join(run['problems'])}")
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Crawl the offline Wikipedia with each arm.")
    parser.add_argument("graph", type=Path)
    parser.add_argument("tasks", type=Path)
    parser.add_argument("out_dir", type=Path)
    parser.add_argument(
        "--embeddings", type=Path, required=True, help="file that keeps the vectors, for every run"
    )
    parser.add_argument("--budget", type=int, default=Plan.budget)
    parser.add_argument("--arms", nargs="+", choices=ARMS, default=ARMS)
    parser.add_argument("--spaces", nargs="+", choices=SPACES, default=Plan.spaces)
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    tunnel = ClaudeTunnel(calls_file=args.out_dir / "llm_calls.jsonl")
    graph = WikiGraph(args.graph)
    plan = Plan(args.out_dir, args.budget, args.arms, args.spaces)
    embeddings = StoredEmbeddings(
        SentenceTransformerEngine(EMBEDDING_MODEL), EMBEDDING_MODEL, args.embeddings
    )
    asyncio.run(run_study(graph, load_tasks(args.tasks), plan, Models(tunnel, embeddings)))
    print(f"{tunnel.calls} live calls, {tunnel.cost_usd:.3f} USD at list price")


if __name__ == "__main__":
    main()
