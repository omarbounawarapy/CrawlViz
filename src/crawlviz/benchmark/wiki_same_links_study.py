"""Lets one crawl drive and judges every arm, with either space, on the links waiting then.

    python -m crawlviz.benchmark.wiki_same_links_study GRAPH_DIR TASKS OUT_DIR --embeddings FILE

Each driver crawls each task as ``wiki_crawl_study`` does, and ``same_links`` replays that crawl
for all arms and spaces. One file is written per task and driver, to ``OUT_DIR/same-links``; a
file that exists is skipped. ``OUT_DIR`` can be the folder of a crawl study: the two share the
model's answers, so a driver that was crawled there with the same budget costs nothing here.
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

from crawlviz.benchmark.claude_tunnel import ClaudeTunnel
from crawlviz.benchmark.llm_cache import CachedLlm
from crawlviz.benchmark.runner import cascade_ranking
from crawlviz.benchmark.same_links import PageAnswers, PageLog, Ranker, replay
from crawlviz.benchmark.space_start import SPACES, GrowthLog, SpaceStart
from crawlviz.benchmark.stored_embeddings import StoredEmbeddings
from crawlviz.benchmark.wiki_crawl_study import (
    ARMS,
    BREADTH_FIRST,
    CASCADE_ARMS,
    SCORING_STRATEGY,
    CrawlTask,
    Models,
    Observers,
    Prepared,
    Variant,
    answers_file,
    crawl,
    load_tasks,
    prepare,
    tokens_used,
)
from crawlviz.benchmark.wiki_graph import WikiGraph
from crawlviz.benchmark.wiki_rank_study import EMBEDDING_MODEL, EXPANSION, MODEL, PROVIDER
from crawlviz.nlp.embedding_engine import SentenceTransformerEngine

logger = logging.getLogger(__name__)

DRIVERS = (BREADTH_FIRST, "cascade_path")
# The calls about one page do not depend on each other.
CALLS_AT_ONCE = 4
JUDGED_ARMS = ("no_llm", "cascade_path", "cascade_path_90", "llm_only_path")


@dataclass(frozen=True)
class SameLinksPlan:
    """What each task is run with."""

    out_dir: Path
    budget: int = 100
    drivers: Sequence[str] = DRIVERS
    arms: Sequence[str] = JUDGED_ARMS
    spaces: Sequence[str] = SPACES

    def files(self, task: CrawlTask) -> dict[Path, str]:
        """The driver of each run of a task, by the file it is written to."""
        folder = self.out_dir / "same-links"
        return {
            folder / f"{task.name}__{driver}__{self.budget}.json": driver for driver in self.drivers
        }


async def _rankers(
    topic: str, plan: SameLinksPlan, models: Models, spaces_dir: Path
) -> tuple[list[Ranker], list[PageAnswers]]:
    """Every arm with every space, and one source of answers for each scoring prompt they use."""
    rankers = []
    answers: dict[str | None, PageAnswers] = {}  # by the task the prompt sets
    for arm in plan.arms:
        for space in plan.spaces:
            ranking = await cascade_ranking(
                topic,
                SpaceStart(models.llm, space),
                EXPANSION,
                SCORING_STRATEGY,
                (PROVIDER, MODEL),
                spaces_dir / f"{arm}-{space}",
                engine=models.engine,
                **CASCADE_ARMS[arm],
            )
            if CASCADE_ARMS[arm]["arm"] != "no_llm":
                prompt = CASCADE_ARMS[arm].get("scoring_task")
                shared = answers.setdefault(prompt, PageAnswers(ranking.links.annotator))
                ranking = ranking.asking(shared)
            rankers.append(Ranker(arm, space, ranking))
    return rankers, list(answers.values())


async def _run(
    prepared: Prepared, driver: str, plan: SameLinksPlan, models: Models
) -> dict[str, Any]:  # Any: one JSON object
    """The driver's crawl and every ranker's choices along it."""

    @cache
    def steps_left(page: str) -> int:
        return int(prepared.steps[prepared.site.article(page)])

    llm = CachedLlm(models.llm, answers_file(plan.out_dir))
    models = Models(llm, models.engine)
    log = PageLog()
    observers = Observers(GrowthLog(partial(tokens_used, llm)), [log])
    result = await crawl(prepared, Variant(driver), plan.budget, models, observers)
    with tempfile.TemporaryDirectory() as spaces:
        rankers, answers = await _rankers(prepared.site.topic, plan, models, Path(spaces))
        chances = await replay(result.visited, log.pages, rankers, answers, steps_left)
    return {
        "driver": driver,
        "budget": plan.budget,
        "valid": result.health.valid,
        "problems": result.health.problems,
        "start_steps": steps_left(prepared.site.seed),
        "visited": result.visited,
        "visited_steps": [steps_left(page) for page in result.visited],
        "links_per_page": [
            len(log.pages[page].links) if page in log.pages else 0 for page in result.visited
        ],
        "chances": [asdict(chance) for chance in chances],
        "rankings": [
            {
                "arm": ranker.arm,
                "space": ranker.space,
                "asked": ranker.asked,
                "unanswered": ranker.unanswered,
                "dropped": ranker.dropped,
                "choices": [asdict(choice) for choice in ranker.choices],
            }
            for ranker in rankers
        ],
    }


async def run_study(
    graph: WikiGraph, tasks: Sequence[CrawlTask], plan: SameLinksPlan, models: Models
) -> None:
    (plan.out_dir / "same-links").mkdir(parents=True, exist_ok=True)
    for task in tasks:
        todo = {file: driver for file, driver in plan.files(task).items() if not file.exists()}
        if not todo:
            continue
        prepared = await asyncio.to_thread(prepare, graph, task)
        for file, driver in todo.items():
            try:
                run = {"task": asdict(task)} | await _run(prepared, driver, plan, models)
            except Exception:
                # Without its file the run is taken up again next time, from the kept answers.
                logger.exception("%s driven by %s did not finish", task.name, driver)
                continue
            file.write_text(json.dumps(run, ensure_ascii=False), encoding="utf-8")
            print(
                f"{task.name:<12} driven by {driver:<14} {len(run['visited']):>4} pages, "
                f"{len(run['chances'])} choices" + ("" if run["valid"] else " | INVALID"),
                flush=True,
            )


def main() -> None:
    parser = argparse.ArgumentParser(description="Judge every arm on the same waiting links.")
    parser.add_argument("graph", type=Path)
    parser.add_argument("tasks", type=Path)
    parser.add_argument("out_dir", type=Path)
    parser.add_argument("--embeddings", type=Path, required=True)
    parser.add_argument("--budget", type=int, default=SameLinksPlan.budget)
    parser.add_argument("--drivers", nargs="+", choices=ARMS, default=DRIVERS)
    parser.add_argument("--arms", nargs="+", choices=tuple(CASCADE_ARMS), default=JUDGED_ARMS)
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    tunnel = ClaudeTunnel(parallel_calls=CALLS_AT_ONCE, calls_file=args.out_dir / "llm_calls.jsonl")
    embeddings = StoredEmbeddings(
        SentenceTransformerEngine(EMBEDDING_MODEL), EMBEDDING_MODEL, args.embeddings
    )
    plan = SameLinksPlan(args.out_dir, args.budget, args.drivers, args.arms)
    models = Models(tunnel, embeddings)
    asyncio.run(run_study(WikiGraph(args.graph), load_tasks(args.tasks), plan, models))
    print(f"{tunnel.calls} live calls, {tunnel.cost_usd:.3f} USD at list price")


if __name__ == "__main__":
    main()
