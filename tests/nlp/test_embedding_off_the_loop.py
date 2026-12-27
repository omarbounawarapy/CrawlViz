"""A model that takes seconds on a large page must not hold up the rest of the crawl."""

import asyncio
import time
from pathlib import Path
from typing import Any, cast

import numpy as np

from crawlviz.nlp import EmbeddingConfig, NlpConfig, NLPService
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine, SentenceTransformerEngine
from crawlviz.offline import ScriptedLlm
from crawlviz.shared import Domain, Link, Node

ENCODE_SECONDS = 0.2
TICK_SECONDS = 0.005
DIM = 8


class _SlowModel:
    """Stands in for the sentence-transformers model; it blocks as the real one does."""

    def __init__(self) -> None:
        self.running = 0
        self.overlapped = False

    def encode(self, texts: list[str], **options: bool) -> np.ndarray:
        self.running += 1
        self.overlapped = self.overlapped or self.running > 1
        time.sleep(ENCODE_SECONDS)
        self.running -= 1
        return np.ones((len(texts), DIM), dtype=np.float32)

    def get_sentence_embedding_dimension(self) -> int:
        return DIM


def _slow_engine() -> tuple[SentenceTransformerEngine, _SlowModel]:
    engine, model = SentenceTransformerEngine("slow"), _SlowModel()
    engine._model, engine._dim = cast(Any, model), DIM  # Any: only encode() is called
    return engine, model


async def _longest_gap(work: "asyncio.Task[Any]") -> float:
    """The longest time the event loop stood still while ``work`` ran."""
    longest, last = 0.0, time.perf_counter()
    while not work.done():
        await asyncio.sleep(TICK_SECONDS)
        now = time.perf_counter()
        longest, last = max(longest, now - last), now
    await work
    return longest


async def test_the_crawl_goes_on_while_a_page_is_embedded(tmp_path: Path) -> None:
    engine, _ = _slow_engine()
    nlp = NLPService(
        blueprint_id="b",
        target_topic="tea",
        llm_handler=ScriptedLlm(),
        expansion_config={"llm_type": "groq", "llm_model": "m"},
        engine=engine,
        embeddings=EmbeddingConfig(),
        settings=NlpConfig(),
        store_base_dir=str(tmp_path),
    )
    await nlp.start()
    parent = Node(1, url="/a", domain=Domain("site", "https://example.com", "a"))
    parent.content = "<p>About tea</p>"
    links = [Link("/green", "green tea", "a cup of green tea")]

    gap = await _longest_gap(asyncio.create_task(nlp.score_links(links, parent)))

    assert gap < ENCODE_SECONDS / 2


async def test_the_model_answers_one_call_at_a_time() -> None:
    engine, model = _slow_engine()

    await asyncio.gather(engine.encode_async("a"), engine.encode_async("b"))

    assert not model.overlapped


async def test_an_engine_that_needs_no_model_answers_without_giving_up_its_turn() -> None:
    """Runs with stand-in embeddings keep the exact order of events the pins record."""
    turns: list[str] = []
    other = asyncio.create_task(_note(turns))

    await HashingEmbeddingEngine().encode_async("tea")
    turns.append("embedded")
    await other

    assert turns == ["embedded", "other"]


async def _note(turns: list[str]) -> None:
    turns.append("other")
