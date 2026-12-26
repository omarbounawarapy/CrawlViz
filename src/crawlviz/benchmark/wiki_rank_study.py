"""Asks each method the same ranking questions and records what it answered.

    python -m crawlviz.benchmark.wiki_rank_study QUESTIONS OUT_DIR

Every answer goes to ``OUT_DIR/answers.jsonl`` as one score per link, so the measures in
``ranking`` can be worked out again without asking anyone. The model's own replies are kept in
``OUT_DIR/llm_cache.jsonl``, and a second run replays them.
"""

import argparse
import asyncio
import json
import logging
from collections import defaultdict
from collections.abc import Iterable
from pathlib import Path

import numpy as np

from crawlviz.benchmark.claude_tunnel import ClaudeTunnel
from crawlviz.benchmark.llm_cache import CachedLlm
from crawlviz.benchmark.ranking import percentile_ranks, ranking_quality
from crawlviz.benchmark.wiki_questions import RankingQuestion, load_questions
from crawlviz.crawl import EventBroker
from crawlviz.events import LlmSender
from crawlviz.nlp import EmbeddingConfig, NlpConfig, NLPService
from crawlviz.priority import DEFAULT_PRIORITY_STRATEGY, PrioritizeStage, PriorityConfig
from crawlviz.scoring import ScoringService
from crawlviz.shared import Domain, Link, Node

logger = logging.getLogger(__name__)

PROVIDER = "claude"
MODEL = "claude-haiku-5-5"
EMBEDDING_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
EXPANSION = {
    "llm_type": PROVIDER,
    "llm_model": MODEL,
    "style": "rich",
    "num_descriptions": 20,
}
QUESTIONS_AT_ONCE = 4
# Below every real score (0 to 100): a link the model left out is ranked last, not at 0.
UNANSWERED = -1.0
# Judging the way to a page by the topic of the next one would score every stepping stone low.
PATH_TASK = """
TASK:
Score each candidate URL independently from 0 to 100 based on how likely following it leads to
pages about target_topic, on that page or through further links. A page about something else
scores high when it is a good step on the way.
relevance_type describes the page itself: is it about target_topic?
""".strip()

Scores = dict[str, list[float]]


class Methods:
    """All ways of ranking links for one topic."""

    def __init__(self, topic: str, llm: LlmSender, nlp: NLPService) -> None:
        self.nlp = nlp
        self.priorities = PrioritizeStage(
            EventBroker(),
            PriorityConfig(),
            strategy_name=DEFAULT_PRIORITY_STRATEGY,
            max_concurrency=1,  # never started: only its arithmetic is used
        )
        self.scorers = {
            "llm_topic": ScoringService(llm, topic, "TOPICAL", PROVIDER, MODEL),
            "llm_path": ScoringService(llm, topic, "PATHFINDING", PROVIDER, MODEL),
        }
        self.scorers["llm_path"].prompt_builder.task = PATH_TASK

    async def scores(self, question: RankingQuestion) -> Scores:
        """One score per link of the question, by method."""
        page = Node(0, url=question.page_url, domain=Domain("frozen", question.page_url, ".//a"))
        page.content = question.page_text
        links = [Link(url=o.url, anchor=o.anchor, context=o.context) for o in question.options]
        await self.nlp.score_links(links, page)
        found: Scores = {
            "chance": [0.0] * len(links),
            "similarity": [link.nlp_vector["anchor_similarity"] for link in links],
            "embeddings": [link._nlp_score for link in links],
        }
        for name, scorer in self.scorers.items():
            for link in links:
                link.score = None
            await scorer.score_links(page, links)
            answered = [UNANSWERED if link.score is None else float(link.score) for link in links]
            found[name] = answered
            blended = self.priorities.compute_priorities(page, links)
            found[f"cascade_{name}"] = [entry["priority"] for entry in blended]
            ranks = percentile_ranks(np.array(answered)) + percentile_ranks(
                np.array(found["embeddings"])
            )
            found[f"mean_rank_{name}"] = ranks.tolist()
        return found


async def _methods(topic: str, out_dir: Path, llm: LlmSender, embedding_model: str) -> Methods:
    spaces = str(out_dir / "spaces")
    nlp = NLPService(
        topic,
        topic,
        llm,
        EXPANSION,
        embeddings=EmbeddingConfig(model_name=embedding_model),
        settings=NlpConfig(),
        store_base_dir=spaces,
    )
    await nlp.start()
    return Methods(topic, llm, nlp)


def _answered(answers_file: Path) -> set[tuple[str, str]]:
    if not answers_file.exists():
        return set()
    answers = map(json.loads, answers_file.read_text("utf-8").splitlines())
    return {(answer["topic"], answer["page"]) for answer in answers}


async def run_study(
    questions: Iterable[RankingQuestion], out_dir: Path, llm: LlmSender, embedding_model: str
) -> None:
    """Ask every method every question; a question already in ``answers.jsonl`` is skipped."""
    answers_file = out_dir / "answers.jsonl"
    done = _answered(answers_file)
    todo = [question for question in questions if (question.topic, question.page) not in done]
    methods = {
        topic: await _methods(topic, out_dir, llm, embedding_model)
        for topic in dict.fromkeys(question.topic for question in todo)
    }
    free = asyncio.Semaphore(QUESTIONS_AT_ONCE)

    async def ask(question: RankingQuestion) -> None:
        async with free:
            try:
                scores = await methods[question.topic].scores(question)
            except Exception:
                # The question stays out of the file, so the next run asks it again.
                logger.exception("No answer for %s", question.page)
                return
        record = {
            "topic": question.topic,
            "page": question.page,
            "steps": question.steps,
            "option_steps": [option.steps for option in question.options],
            "scores": scores,
        }
        answers.write(json.dumps(record, ensure_ascii=False) + "\n")
        answers.flush()

    with answers_file.open("a", encoding="utf-8") as answers:
        await asyncio.gather(*(ask(question) for question in todo))


def summary(answers_file: Path) -> str:
    """Per distance and method, the mean of each measure over the questions."""
    measured: dict[tuple[int, str], list[tuple[float, float, float]]] = defaultdict(list)
    for line in answers_file.read_text("utf-8").splitlines():
        answer = json.loads(line)
        steps = np.array(answer["option_steps"])
        for method, scores in answer["scores"].items():
            quality = ranking_quality(np.array(scores), steps)
            if quality is not None:
                measured[answer["steps"], method].append(
                    (quality.best_first, quality.focus, quality.wasted_steps)
                )
    rows = [f"{'steps':>5} {'method':<20} {'pages':>5} {'best 1st':>8} {'focus':>6} {'wasted':>6}"]
    for (distance, method), values in sorted(measured.items(), key=lambda item: item[0][0]):
        best_first, focus, wasted = np.mean(values, axis=0)
        rows.append(
            f"{distance:>5} {method:<20} {len(values):>5} {best_first:>8.2f} {focus:>6.2f} "
            f"{wasted:>6.2f}"
        )
    return "\n".join(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare ways of ranking links.")
    parser.add_argument("questions", type=Path)
    parser.add_argument("out_dir", type=Path)
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    tunnel = ClaudeTunnel(
        parallel_calls=QUESTIONS_AT_ONCE, calls_file=args.out_dir / "llm_calls.jsonl"
    )
    llm = CachedLlm(tunnel, args.out_dir / "llm_cache.jsonl")
    asyncio.run(run_study(load_questions(args.questions), args.out_dir, llm, EMBEDDING_MODEL))
    print(summary(args.out_dir / "answers.jsonl"))
    print(f"{tunnel.calls} live calls, {tunnel.cost_usd:.3f} USD at list price")


if __name__ == "__main__":
    main()
