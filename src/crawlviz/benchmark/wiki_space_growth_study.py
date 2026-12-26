"""Does a larger semantic space rank links better? The same questions, asked of a growing space.

    python -m crawlviz.benchmark.wiki_space_growth_study QUESTIONS RUNS_DIR OUT --embeddings FILE

``RUNS_DIR`` holds runs of ``wiki_crawl_study`` whose space grew. Each run's space is rebuilt at
several sizes, and each copy ranks the links of the same ``QUESTIONS`` with the embeddings alone.
The links do not change, so a difference between two sizes can only come from the space.

A space of the same size grown from another topic's crawl is asked the same questions: if it does
as well, the size helps and not what was learned. Questions about a page the crawl had read are
counted apart, because the space may hold descriptions of their very links.
"""

import argparse
import asyncio
import json
from collections import defaultdict
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import numpy as np

from crawlviz.benchmark.choice_curves import MEASURES, resampled_interval
from crawlviz.benchmark.frontier_choices import page_name
from crawlviz.benchmark.ranking import chance_quality, ranking_quality
from crawlviz.benchmark.space_start import SPACES
from crawlviz.benchmark.stored_embeddings import StoredEmbeddings
from crawlviz.benchmark.wiki_questions import RankingQuestion, load_questions
from crawlviz.benchmark.wiki_rank_study import EMBEDDING_MODEL
from crawlviz.nlp import BaseEmbeddingEngine, LinkFeatureScorer, NlpConfig, VectorSpace
from crawlviz.nlp.embedding_engine import SentenceTransformerEngine
from crawlviz.shared import Domain, Link, Node

# Entries added to the space a crawl started with. Doubling, because each further entry is
# expected to add less than the one before.
SIZES = (0, 10, 20, 40, 80, 160, 320, 640, 1280)
OWN = "own"
OTHER_TOPIC = "other topic"
CHANCE = "chance"

Json = dict[str, Any]  # Any: one JSON object


@dataclass(frozen=True)
class Entry:
    """One entry of a space: what was embedded, and what the space kept about it.

    The two differ for the descriptions a space starts with: it keeps no text for them, so their
    words do not count as the topic's vocabulary. A copy has to leave them out as well.
    """

    text: str
    metadata: Json


def recorded_entries(run: Json) -> list[Entry]:
    """The space of a run, in the order it was added.

    Raises:
        ValueError: If the run does not hold the text of every entry.
    """
    kept: list[Json] = run["space_entries"]
    descriptions: list[str] = run.get("start_descriptions", [])
    without_text = sum("text" not in metadata for metadata in kept)
    if without_text != len(descriptions):
        raise ValueError(
            f"{without_text} entries of the space have no text, "
            f"but the run holds {len(descriptions)} start descriptions"
        )
    unnamed = iter(descriptions)
    return [Entry(some["text"] if "text" in some else next(unnamed), some) for some in kept]


@dataclass(frozen=True)
class GrownSpace:
    """What one crawl's space held, in the order it was added."""

    run: str
    topic: str
    space: str  # how it started: one of SPACES
    start: list[Entry]
    grown: list[Entry]
    visited: frozenset[str]

    @classmethod
    def of(cls, name: str, run: Json) -> "GrownSpace":
        first = run["growth"][0]["space_size"]
        entries = recorded_entries(run)
        return cls(
            name,
            run["task"]["topic"],
            run["space"],
            entries[:first],
            entries[first:],
            frozenset(run["visited"]),
        )


def load_spaces(runs_dir: Path) -> list[GrownSpace]:
    """The spaces of the valid runs that grew one."""
    runs = {file.stem: json.loads(file.read_text("utf-8")) for file in runs_dir.glob("*.json")}
    spaces = [GrownSpace.of(name, runs[name]) for name in sorted(runs) if runs[name]["valid"]]
    return [space for space in spaces if space.grown]


def stranger_to(space: GrownSpace, spaces: Sequence[GrownSpace]) -> GrownSpace | None:
    """The space of another topic that started the same way and grew the most."""
    others = [some for some in spaces if some.topic != space.topic and some.space == space.space]
    return max(others, key=lambda some: len(some.grown), default=None)


def copies(
    space: GrownSpace, stranger: GrownSpace | None, sizes: Iterable[int] = SIZES
) -> Iterator[tuple[str, int, list[Entry]]]:
    """The space at each size it reached, grown from its own crawl and from the stranger's."""
    sources = {OWN: space.grown} | ({} if stranger is None else {OTHER_TOPIC: stranger.grown})
    for source, grown in sources.items():
        for size in sizes:
            if size <= len(grown):
                yield source, size, space.start + grown[:size]


@dataclass(frozen=True)
class Embedded:
    """A question with everything about it that does not depend on the space."""

    question: RankingQuestion
    steps: np.ndarray
    vectors: Mapping[str, np.ndarray]

    def links(self) -> list[Link]:
        return [Link(o.url, o.anchor, o.context) for o in self.question.options]


class SpaceCopy:
    """Scores links with the embeddings and one state of a space, as a crawl would."""

    def __init__(self, engine: BaseEmbeddingEngine, topic: str, entries: Sequence[Entry]) -> None:
        self._topic = topic
        self._target = engine.encode(topic)
        self._scorer = LinkFeatureScorer(engine, NlpConfig())
        self._space = VectorSpace(engine.dim)
        vectors = engine.encode([entry.text for entry in entries])
        self._space.add_batch(
            [(str(i), vector, entries[i].metadata) for i, vector in enumerate(vectors)],
        )

    async def scores(self, asked: Embedded) -> np.ndarray:
        question = asked.question
        page = Node(0, url=question.page_url, domain=Domain("frozen", question.page_url, ".//a"))
        page.content = question.page_text
        context = await self._scorer.parent_context(page, self._space, self._target, self._topic)
        links = asked.links()
        for link in links:
            await self._scorer.score_link(link, context, asked.vectors)
        return np.array([link._nlp_score for link in links])


async def embed(
    engine: BaseEmbeddingEngine, questions: Iterable[RankingQuestion]
) -> list[Embedded]:
    scorer = LinkFeatureScorer(engine, NlpConfig())
    embedded = []
    for question in questions:
        asked = Embedded(question, np.array([option.steps for option in question.options]), {})
        vectors = await scorer.embed_links(asked.links())
        embedded.append(Embedded(question, asked.steps, vectors))
    return embedded


async def ask(
    space: GrownSpace,
    stranger: GrownSpace | None,
    questions: Sequence[Embedded],
    engine: BaseEmbeddingEngine,
) -> list[Json]:
    """One record per question, source and size: how well that copy of the space ranked it."""
    mine = [asked for asked in questions if asked.question.topic == space.topic]
    records = []
    for source, size, entries in copies(space, stranger):
        copy = SpaceCopy(engine, space.topic, entries)
        for asked in mine:
            quality = ranking_quality(await copy.scores(asked), asked.steps)
            chance = chance_quality(asked.steps)
            if quality is None or chance is None:
                continue
            records.append(
                {
                    "run": space.run,
                    "topic": space.topic,
                    "space": space.space,
                    "source": source,
                    "added": size,
                    "page": asked.question.page,
                    "steps": asked.question.steps,
                    "page_was_read": page_name(asked.question.page_url) in space.visited,
                    "quality": asdict(quality),
                    "chance": asdict(chance),
                }
            )
    return records


def _by_topic(records: Iterable[Json], measure: str, of: str = "quality") -> dict[str, float]:
    values: dict[str, list[float]] = defaultdict(list)
    for record in records:
        values[record["topic"]].append(record[of][measure])
    return {topic: float(np.mean(some)) for topic, some in values.items()}


def _mean(by_topic: Mapping[str, float]) -> str:
    return f"{np.mean(list(by_topic.values())):.2f}" if by_topic else "-"


def _against(new: Mapping[str, float], old: Mapping[str, float]) -> str:
    """Mean difference over the topics both have, with the interval of drawing topics again."""
    differences = [new[topic] - old[topic] for topic in new if topic in old]
    if not differences:
        return f"{'-':>22}"
    interval = resampled_interval(differences)
    spread = "[{:+.2f}, {:+.2f}]".format(*interval) if interval else ""
    return f"{np.mean(differences):>+6.2f} {spread:<15}"


def report(records: Sequence[Json], measure: str) -> str:
    """One table per way of starting: each size against the start and against the other topic."""
    lines = []
    for space in SPACES:
        found: dict[tuple[str, int], list[Json]] = defaultdict(list)
        for record in records:
            if record["space"] == space:
                found[record["source"], record["added"]].append(record)
        if not found:
            continue
        lines += [
            "",
            f"{space} | {measure} | embeddings only, the same links at every size",
            f"{'added':>6} topics questions {OWN:>6} {OTHER_TOPIC:>12} {CHANCE:>7}   "
            f"{'own - size before':<22}   {'own - start':<22}   own - other topic",
        ]
        start = before = _by_topic(found[OWN, 0], measure)
        for size in sorted({added for source, added in found if source == OWN}):
            own_records = found[OWN, size]
            own = _by_topic(own_records, measure)
            other = _by_topic(found.get((OTHER_TOPIC, size), []), measure)
            chance = _by_topic(own_records, measure, CHANCE)
            lines.append(
                f"{size:>6} {len(own):>6} {len(own_records):>9} {_mean(own):>6} "
                f"{_mean(other):>12} {_mean(chance):>7}   "
                f"{_against(own, before)}   {_against(own, start)}   {_against(own, other)}"
            )
            before = own
    return "\n".join(lines)


async def run_study(
    questions: Iterable[RankingQuestion],
    spaces: Sequence[GrownSpace],
    engine: BaseEmbeddingEngine,
    out: Path,
) -> list[Json]:
    """Ask every question of every copy of its topic's spaces; ``out`` gets one record a line."""
    topics = {space.topic for space in spaces}
    embedded = await embed(engine, (some for some in questions if some.topic in topics))
    records = []
    for space in spaces:
        records += await ask(space, stranger_to(space, spaces), embedded, engine)
        print(f"{space.run}: {len(space.start)} entries at the start, {len(space.grown)} added")
    out.write_text(
        "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records), "utf-8"
    )
    return records


def main() -> None:
    parser = argparse.ArgumentParser(description="Rank the same links with a growing space.")
    parser.add_argument("questions", type=Path)
    parser.add_argument("runs", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--embeddings", type=Path, required=True)
    args = parser.parse_args()
    engine = StoredEmbeddings(
        SentenceTransformerEngine(EMBEDDING_MODEL), EMBEDDING_MODEL, args.embeddings
    )
    spaces = load_spaces(args.runs)
    records = asyncio.run(run_study(load_questions(args.questions), spaces, engine, args.out))
    unread = [record for record in records if not record["page_was_read"]]
    for measure in MEASURES:
        print(report(unread, measure))
    print(f"\n{len(records) - len(unread)} answers about pages the crawl had read are left out.")


if __name__ == "__main__":
    main()
