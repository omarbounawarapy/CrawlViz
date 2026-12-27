"""The embedding model and the semantic space report what they are doing."""

import asyncio
from pathlib import Path

import pytest

from crawlviz.contracts import EmbedderFacts, SpaceFacts
from crawlviz.nlp import EmbeddingConfig, NlpConfig, NLPService
from crawlviz.nlp.embedding_engine import BaseEmbeddingEngine, HashingEmbeddingEngine
from crawlviz.telemetry import StatusBoard


class SilentLlm:
    async def send(self, context: object) -> dict[str, list[str]]:
        return {"descriptions": ["dense stars", "event horizon"]}


class BrokenEngine(HashingEmbeddingEngine):
    def __init__(self, error: Exception) -> None:
        super().__init__()
        self.error = error

    @property
    def dim(self) -> int:
        raise self.error


def service(
    tmp_path: Path, board: StatusBoard, engine: BaseEmbeddingEngine | None = None
) -> NLPService:
    return NLPService(
        blueprint_id="bp",
        target_topic="black holes",
        llm_handler=SilentLlm(),
        expansion_config={"llm_type": "x", "llm_model": "y"},
        engine=engine or HashingEmbeddingEngine(),
        embeddings=EmbeddingConfig(),
        settings=NlpConfig(),
        store_base_dir=str(tmp_path),
        status_reporter=board,
    )


def history(board: StatusBoard) -> list[tuple[str, str, str | None]]:
    seen: list[tuple[str, str, str | None]] = []
    board.add_listener(lambda entry: seen.append((entry.subsystem, entry.state, entry.reason)))
    return seen


def test_a_first_start_goes_from_loading_the_model_to_a_built_space(tmp_path: Path) -> None:
    board = StatusBoard()
    seen = history(board)
    asyncio.run(service(tmp_path, board).start())
    assert seen == [
        ("embedder", "starting", "loading_model"),
        ("space", "waiting", "waiting_for_embedder"),
        ("embedder", "ready", None),
        ("space", "starting", "building"),
        ("space", "ready", None),
    ]
    entries = board.snapshot().subsystems
    assert entries["embedder"].facts == EmbedderFacts(model="hashing", dimensions=64)
    assert entries["space"].facts == SpaceFacts(vectors=3, loaded_from_store=False)


def test_a_later_start_loads_the_saved_space(tmp_path: Path) -> None:
    asyncio.run(service(tmp_path, StatusBoard()).start())
    board = StatusBoard()
    seen = history(board)
    asyncio.run(service(tmp_path, board).start())
    assert ("space", "starting", "loading_saved") in seen
    assert board.snapshot().subsystems["space"].facts == SpaceFacts(
        vectors=3, loaded_from_store=True
    )


@pytest.mark.parametrize(
    ("error", "reason"),
    [(OSError("not in the cache"), "model_missing"), (ValueError("bad"), "load_failed")],
)
def test_a_model_that_does_not_load_is_reported_and_still_raised(
    tmp_path: Path, error: Exception, reason: str
) -> None:
    board = StatusBoard()
    with pytest.raises(type(error)):
        asyncio.run(service(tmp_path, board, BrokenEngine(error)).start())
    entry = board.snapshot().subsystems["embedder"]
    assert (entry.state, entry.reason) == ("failed", reason)


def test_a_space_that_cannot_be_built_is_reported_and_still_raised(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    board = StatusBoard()
    nlp = service(tmp_path, board)

    async def fail() -> None:
        raise RuntimeError("disk full")

    monkeypatch.setattr(nlp, "build_space", fail)
    with pytest.raises(RuntimeError):
        asyncio.run(nlp.start())
    entry = board.snapshot().subsystems["space"]
    assert (entry.state, entry.reason) == ("failed", "build_failed")
