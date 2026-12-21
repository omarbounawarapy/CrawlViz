"""SpaceBootstrapper builds a blueprint's first space: seeds, target, trace order."""

import asyncio
import hashlib
from typing import Any

import numpy as np

from crawlviz.nlp import SpaceBootstrapper, VectorSpace
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine

TOPIC = "insulin resistance and type 2 diabetes"
SEEDS = ["insulin resistance in diabetes", "metformin and glucose control"]
EXPANSION = {"llm_type": "x", "llm_model": "m", "num_descriptions": 2, "style": "balanced"}


class SeedLlm:
    async def send(self, context: object) -> dict[str, list[str]]:
        return {"descriptions": SEEDS}


class RecordingTracer:
    def __init__(self, log: list[str]) -> None:
        self.log = log

    async def emit(self, event: object) -> None:
        self.log.append(type(event).__name__)


def test_seeds_and_target_reach_the_space_before_bootstrap_is_reported() -> None:
    log: list[str] = []
    adopted: dict[str, Any] = {}

    def adopt(space: VectorSpace, target_vec: np.ndarray) -> None:
        log.append("adopt")
        adopted.update(space=space, target=target_vec)

    bootstrapper = SpaceBootstrapper(
        "bp",
        HashingEmbeddingEngine(),
        SeedLlm(),  # type: ignore[arg-type]
        EXPANSION,
        tracer=RecordingTracer(log),
    )
    asyncio.run(bootstrapper.build(TOPIC, adopt))

    assert log == [
        "EXP_Triggered",
        "EXP_PromptBuilt",
        "EXP_SeedsGenerated",
        "adopt",
        "EXP_SpaceBootstrapped",
    ]
    space = adopted["space"]
    kinds = [entry.metadata["type"] for entry in space.entries]
    assert kinds == ["seed", "seed", "target"]
    assert space.entries[-1].key == "__target__bp"
    assert np.allclose(adopted["target"], HashingEmbeddingEngine().encode(TOPIC))
    assert bootstrapper.outcomes["ok"] == 1


def test_seed_keys_are_the_same_in_every_process() -> None:
    # Python's hash() is salted per process, so a seed key built from it changed between
    # runs and saved spaces could not be compared. A content digest does not.
    adopted: dict[str, Any] = {}
    bootstrapper = SpaceBootstrapper(
        "bp",
        HashingEmbeddingEngine(),
        SeedLlm(),  # type: ignore[arg-type]
        EXPANSION,
    )
    asyncio.run(bootstrapper.build(TOPIC, lambda space, _target: adopted.update(space=space)))

    seed_keys = [e.key for e in adopted["space"].entries if e.metadata["type"] == "seed"]
    assert seed_keys == [
        f"seed::bp::{hashlib.sha256(seed.encode()).hexdigest()[:16]}" for seed in SEEDS
    ]
