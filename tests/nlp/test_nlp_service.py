"""NLPService end to end with the hashing embedding engine: no MiniLM, no LLM, no network."""

import asyncio
from collections.abc import Coroutine
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from crawlviz.llm import LlmContext
from crawlviz.nlp import EmbeddingConfig, NlpConfig, NLPService
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine, create_embedding_engine
from crawlviz.shared import Link

TOPIC = "insulin resistance and type 2 diabetes treatment"
SEEDS = [
    "insulin resistance in type 2 diabetes",
    "metformin diabetes treatment and glucose control",
    "pancreas insulin secretion and blood glucose",
    "diabetes diet exercise and insulin sensitivity",
]


class SeedLlm:
    async def send(self, context: LlmContext) -> dict[str, Any]:
        return {"descriptions": SEEDS}


def make(tmp_path: Path, engine: HashingEmbeddingEngine | None = None, **kw: Any) -> NLPService:
    return NLPService(
        blueprint_id="bp",
        target_topic=TOPIC,
        llm_handler=SeedLlm(),
        expansion_config={
            "llm_type": "x",
            "llm_model": "m",
            "num_descriptions": 4,
            "style": "balanced",
        },
        embeddings=EmbeddingConfig(),
        settings=NlpConfig(),
        store_base_dir=str(tmp_path / "space"),
        engine=engine or HashingEmbeddingEngine(),
        **kw,
    )


def space_size(svc: NLPService) -> int:
    assert svc.space is not None
    return len(svc.space)


def run[Result](coro: Coroutine[Any, Any, Result]) -> Result:
    return asyncio.run(coro)


def test_engine_is_deterministic_and_shares_words() -> None:
    e = HashingEmbeddingEngine()
    a, b, c = e.encode(["insulin diabetes", "insulin diabetes", "football league"])
    assert (a == b).all() and float(a @ c) == 0.0
    assert e.encode("x").shape == (e.dim,)
    assert create_embedding_engine("hashing", dim=16).dim == 16


def test_relevant_link_outscores_irrelevant_link(tmp_path: Path) -> None:
    svc = make(tmp_path)

    async def go() -> list[Link]:
        await svc.start()
        links = [
            Link(
                "http://s/a",
                "insulin resistance in diabetes",
                "how diabetes treatment targets insulin",
            ),
            Link("http://s/b", "football league table", "match results and transfers"),
        ]
        parent = SimpleNamespace(content="<p>diabetes and insulin treatment</p>")
        return await svc.score_links(links, parent)

    good, bad = run(go())
    assert good._nlp_score > bad._nlp_score
    assert good.nlp_vector and bad.nlp_vector


def test_expansions_reach_the_space_only_after_flush(tmp_path: Path) -> None:
    svc = make(tmp_path)

    async def go() -> int:
        await svc.start()
        before = space_size(svc)
        assert before == len(SEEDS) + 1  # the seed descriptions and the target
        link = Link("http://s/a", "a", "b")
        link.relevance_type = "direct"
        link.expansions = ["glucose metabolism", "beta cell function"]
        await svc.update_space([link])
        assert space_size(svc) == before  # space is stable until flushed
        svc.flush_buffer()
        return before

    before = run(go())
    assert space_size(svc) == before + 2


def test_space_built_with_another_model_fails_loudly(tmp_path: Path) -> None:
    run(make(tmp_path, HashingEmbeddingEngine(dim=64)).start())  # persists a 64-d space
    other = make(tmp_path, HashingEmbeddingEngine(dim=32))
    with pytest.raises(ValueError, match="different model"):
        run(other.start())
