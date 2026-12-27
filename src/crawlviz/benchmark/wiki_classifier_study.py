"""Does a classifier trained on the LLM's scores rank links better than the space they grew?

    python -m crawlviz.benchmark.wiki_classifier_study QUESTIONS RUNS_DIR OUT --embeddings FILE

The questions, crawls and sizes are those of ``wiki_space_growth_study``. A crawl teaches its
space with descriptions of the links the LLM liked. Here the same answers train a ridge
regression from a link's embeddings to the LLM's score, high and low scores alike. At each size
it has read the answers the space had learned from by then; the last one is read whole, which
favours the classifier a little.

Five methods rank each question: the grown space, the classifier, one that learned only how the
links of one answer differ from each other, the space the crawl started with together with the
classifier (mean of their ranks), and a classifier trained on the crawl of another topic, which
shows how much comes from the topic. Runs need ``answers``: the LLM's
scores, and for each answer how many entries the space had learned after it.
"""

import argparse
import asyncio
import json
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.linear_model import RidgeCV

from crawlviz.benchmark.choice_curves import MEASURES, resampled_interval
from crawlviz.benchmark.frontier_choices import page_name
from crawlviz.benchmark.ranking import chance_quality, percentile_ranks, ranking_quality
from crawlviz.benchmark.space_start import SPACES
from crawlviz.benchmark.stored_embeddings import StoredEmbeddings
from crawlviz.benchmark.wiki_questions import RankingQuestion, load_questions
from crawlviz.benchmark.wiki_rank_study import EMBEDDING_MODEL
from crawlviz.benchmark.wiki_space_growth_study import (
    SIZES,
    Embedded,
    GrownSpace,
    SpaceCopy,
    embed,
    load_spaces,
    stranger_to,
)
from crawlviz.nlp import BaseEmbeddingEngine, LinkFeatureScorer, NlpConfig
from crawlviz.nlp.embedding_engine import SentenceTransformerEngine
from crawlviz.nlp.link_features import LinkTexts
from crawlviz.shared import Link

GROWN_SPACE = "grown space"
CLASSIFIER = "classifier"
WITHIN_ANSWER = "classifier within answers"
START_AND_CLASSIFIER = "start space + classifier"
OTHER_CLASSIFIER = "classifier, other topic"
METHODS = (GROWN_SPACE, CLASSIFIER, WITHIN_ANSWER, START_AND_CLASSIFIER, OTHER_CLASSIFIER)
CHANCE = "chance"
# How strongly the weights are held back; the training links choose, leaving one out at a time.
PENALTIES = np.logspace(-2, 3, 11)

Json = dict[str, Any]  # Any: one JSON object


@dataclass(frozen=True)
class Judged:
    """One link as the LLM saw it, and its score from 0 to 100."""

    link: Link
    score: float


@dataclass(frozen=True)
class Answer:
    """One answer of the LLM; ``learned`` counts the entries the space had after it."""

    learned: int
    judged: list[Judged]


def load_answers(runs_dir: Path, run: str) -> list[Answer]:
    """The LLM's answers of a run, in the order it gave them."""
    saved = json.loads((runs_dir / f"{run}.json").read_text("utf-8"))["answers"]
    return [
        Answer(
            answer["learned"],
            [
                Judged(Link(link["url"], link["anchor"], link["context"]), link["score"])
                for link in answer["links"]
            ],
        )
        for answer in saved
    ]


def read_by(answers: Sequence[Answer], size: int) -> list[Answer]:
    """The answers given by the time the space had learned ``size`` entries."""
    read: list[Answer] = []
    if size == 0:
        return read
    for answer in answers:
        read.append(answer)
        if answer.learned >= size:
            break
    return read


def features(links: Iterable[Link], vectors: Mapping[str, np.ndarray], dim: int) -> np.ndarray:
    """The three embeddings the crawler computes for a link, side by side."""

    def row(link: Link) -> np.ndarray:
        texts = LinkTexts.of(link)
        parts = (texts.anchor, texts.link, texts.context)
        return np.concatenate([vectors[text] if text else np.zeros(dim) for text in parts])

    return np.array([row(link) for link in links])


class LinkClassifier:
    """Predicts the LLM's score of a link from its embeddings."""

    def __init__(self, inputs: np.ndarray, scores: np.ndarray) -> None:
        self._model = RidgeCV(alphas=PENALTIES).fit(inputs, scores)

    def scores(self, inputs: np.ndarray) -> np.ndarray:
        predicted: np.ndarray = self._model.predict(inputs)
        return predicted


def centred(values: np.ndarray, lengths: Iterable[int]) -> np.ndarray:
    """``values`` less the mean of their group; the groups follow each other, ``lengths`` long."""
    ends = np.cumsum(list(lengths))[:-1]
    return np.concatenate([group - group.mean(axis=0) for group in np.split(values, ends)])


@dataclass(frozen=True)
class Trained:
    """What one crawl taught by the time its space had a given size."""

    links_read: int
    plain: LinkClassifier
    within_answers: LinkClassifier


async def train(answers: Sequence[Answer], engine: BaseEmbeddingEngine) -> dict[int, Trained]:
    """The classifiers for each size the space reached."""
    reached = answers[-1].learned if answers else 0
    judged = [one for answer in answers for one in answer.judged]
    vectors = await LinkFeatureScorer(engine, NlpConfig()).embed_links(one.link for one in judged)
    trained = {}
    for size in SIZES:
        read = [some for some in read_by(answers, size) if some.judged] if size <= reached else []
        if read:
            links = [one for answer in read for one in answer.judged]
            inputs = features((one.link for one in links), vectors, engine.dim)
            scores = np.array([one.score for one in links])
            lengths = [len(answer.judged) for answer in read]
            trained[size] = Trained(
                len(links),
                LinkClassifier(inputs, scores),
                LinkClassifier(centred(inputs, lengths), centred(scores, lengths)),
            )
    return trained


async def ask(
    space: GrownSpace,
    own: Mapping[int, Trained],
    other: Mapping[int, Trained],
    questions: Sequence[Embedded],
    engine: BaseEmbeddingEngine,
) -> list[Json]:
    """One record per question, size and method."""
    mine = [asked for asked in questions if asked.question.topic == space.topic]
    inputs = [features(asked.links(), asked.vectors, engine.dim) for asked in mine]
    start = SpaceCopy(engine, space.topic, space.start)
    start_scores = [await start.scores(asked) for asked in mine]
    records = []
    for size, trained in own.items():
        grown = SpaceCopy(engine, space.topic, space.start + space.grown[:size])
        for asked, asked_inputs, at_start in zip(mine, inputs, start_scores, strict=True):
            predicted = trained.plain.scores(asked_inputs)
            scores = {
                GROWN_SPACE: await grown.scores(asked),
                CLASSIFIER: predicted,
                WITHIN_ANSWER: trained.within_answers.scores(asked_inputs),
                START_AND_CLASSIFIER: percentile_ranks(at_start) + percentile_ranks(predicted),
            }
            if size in other:
                scores[OTHER_CLASSIFIER] = other[size].plain.scores(asked_inputs)
            records += _records(space, size, trained.links_read, asked, scores)
    return records


def _records(
    space: GrownSpace,
    size: int,
    links_read: int,
    asked: Embedded,
    scores: Mapping[str, np.ndarray],
) -> list[Json]:
    chance = chance_quality(asked.steps)
    if chance is None:
        return []
    about: Json = {
        "run": space.run,
        "topic": space.topic,
        "space": space.space,
        "added": size,
        "links_read": links_read,
        "page": asked.question.page,
        "page_was_read": page_name(asked.question.page_url) in space.visited,
    }
    qualities = {name: ranking_quality(some, asked.steps) for name, some in scores.items()}
    qualities[CHANCE] = chance
    return [
        about | {"method": name, "quality": asdict(quality)}
        for name, quality in qualities.items()
        if quality is not None
    ]


def by_topic(records: Iterable[Json], measure: str) -> dict[str, float]:
    values: dict[str, list[float]] = defaultdict(list)
    for record in records:
        values[record["topic"]].append(record["quality"][measure])
    return {topic: float(np.mean(some)) for topic, some in values.items()}


def _against(new: Mapping[str, float], old: Mapping[str, float]) -> str:
    """Mean difference over the topics both have, with the interval of drawing topics again."""
    differences = [new[topic] - old[topic] for topic in new if topic in old]
    if not differences:
        return "-"
    interval = resampled_interval(differences)
    spread = " [{:+.2f}, {:+.2f}]".format(*interval) if interval else ""
    return f"{np.mean(differences):+.2f}{spread}"


def report(records: Sequence[Json], measure: str) -> str:
    """One table per way of starting the space: each method, and its lead over the grown space."""
    groups: dict[tuple[str, int, str], list[Json]] = defaultdict(list)
    for record in records:
        groups[record["space"], record["added"], record["method"]].append(record)
    lines = []
    for space in SPACES:
        sizes = sorted({size for some, size, _ in groups if some == space})
        if not sizes:
            continue
        header = [f"{'learned':>7} topics  links"]
        header += [f"{name + ' (minus grown)':<40}" for name in METHODS if name != GROWN_SPACE]
        lines += ["", f"{space} | {measure} | embeddings only, no LLM call at ranking time"]
        lines.append("  ".join([header[0], f"{CHANCE:>6}", f"{GROWN_SPACE:>11}", *header[1:]]))
        for size in sizes:
            found = {name: groups[space, size, name] for name in (*METHODS, CHANCE)}
            means = {name: by_topic(some, measure) for name, some in found.items()}
            links = {record["run"]: record["links_read"] for record in found[CHANCE]}
            cells = [f"{size:>7} {len(means[CHANCE]):>6} {np.mean(list(links.values())):>6.0f}"]
            cells.append(f"{np.mean(list(means[CHANCE].values())):>6.2f}")
            cells.append(f"{np.mean(list(means[GROWN_SPACE].values())):>11.2f}")
            for name in METHODS:
                if name == GROWN_SPACE:
                    continue
                mean = f"{np.mean(list(means[name].values())):.2f}" if means[name] else "-"
                cells.append(f"{mean + '  ' + _against(means[name], means[GROWN_SPACE]):<40}")
            lines.append("  ".join(cells).rstrip())
    return "\n".join(lines)


async def run_study(
    questions: Iterable[RankingQuestion],
    spaces: Sequence[GrownSpace],
    answers: Mapping[str, Sequence[Answer]],
    engine: BaseEmbeddingEngine,
    out: Path,
) -> list[Json]:
    """Ask every question of every method; ``out`` gets one record a line."""
    topics = {space.topic for space in spaces}
    embedded = await embed(engine, (some for some in questions if some.topic in topics))
    trained = {space.run: await train(answers[space.run], engine) for space in spaces}
    records = []
    for space in spaces:
        stranger = stranger_to(space, spaces)
        other = {} if stranger is None else trained[stranger.run]
        records += await ask(space, trained[space.run], other, embedded, engine)
        print(f"{space.run}: classifiers at {sorted(trained[space.run])} learned entries")
    out.write_text(
        "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records), "utf-8"
    )
    return records


def main() -> None:
    parser = argparse.ArgumentParser(description="A classifier against the growing space.")
    parser.add_argument("questions", type=Path)
    parser.add_argument("runs", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--embeddings", type=Path, required=True)
    args = parser.parse_args()
    engine = StoredEmbeddings(
        SentenceTransformerEngine(EMBEDDING_MODEL), EMBEDDING_MODEL, args.embeddings
    )
    spaces = load_spaces(args.runs)
    answers = {space.run: load_answers(args.runs, space.run) for space in spaces}
    records = asyncio.run(
        run_study(load_questions(args.questions), spaces, answers, engine, args.out)
    )
    unread = [record for record in records if not record["page_was_read"]]
    for measure in MEASURES:
        print(report(unread, measure))


if __name__ == "__main__":
    main()
