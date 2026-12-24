"""The live feed runs before the slow steps of a crawl's start, so the UI can follow them."""

import asyncio
import json
import socket
import threading
from pathlib import Path
from typing import Any

import pytest
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed

from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from tests.synthetic_crawl import SyntheticCrawl, build_synthetic_crawl

WAIT_SECONDS = 10.0
PAGE_BUDGET = 50


class SlowModel:
    """An embedding model that loads when the test says so, or fails to."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, error: Exception | None = None) -> None:
        self.loaded = threading.Event()
        real = HashingEmbeddingEngine.dim
        assert isinstance(real, property) and real.fget is not None
        read_dim = real.fget

        def dim(engine: HashingEmbeddingEngine) -> int:
            assert self.loaded.wait(WAIT_SECONDS)
            if error is not None:
                raise error
            return int(read_dim(engine))

        monkeypatch.setattr(HashingEmbeddingEngine, "dim", property(dim))


async def _connect(crawl: SyntheticCrawl) -> ClientConnection:
    async with asyncio.timeout(WAIT_SECONDS):
        while True:
            try:
                return await connect(f"ws://localhost:{crawl.crawler.ui_port}")
            except OSError:
                await asyncio.sleep(0.01)


async def _statuses(client: ClientConnection) -> list[tuple[str, str, str | None]]:
    """Every subsystem status until the server closes the connection."""
    seen = []
    try:
        async for raw in client:
            message: dict[str, Any] = json.loads(raw)
            if message["type"] == "SUBSYSTEM_STATUS":
                status = message["entry"]
                seen.append((status["subsystem"], status["state"], status["reason"]))
    except ConnectionClosed:
        pass
    return seen


async def test_a_client_that_connects_while_the_model_loads_sees_it_become_ready(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    model = SlowModel(monkeypatch)
    crawl = build_synthetic_crawl(tmp_path, page_budget=PAGE_BUDGET)
    run = asyncio.create_task(crawl.crawler.start())
    client = await _connect(crawl)
    model.loaded.set()

    seen = await asyncio.wait_for(_statuses(client), WAIT_SECONDS)
    await asyncio.wait_for(run, WAIT_SECONDS)

    ready = {subsystem for subsystem, state, _ in seen if state == "ready"}
    assert {"embedder", "space", "fetch", "export"} <= ready


async def test_a_model_that_is_missing_is_shown_and_the_port_is_freed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    model = SlowModel(monkeypatch, error=OSError("no such model here"))
    crawl = build_synthetic_crawl(tmp_path, page_budget=PAGE_BUDGET)
    run = asyncio.create_task(crawl.crawler.start())
    client = await _connect(crawl)
    model.loaded.set()

    seen = await asyncio.wait_for(_statuses(client), WAIT_SECONDS)
    with pytest.raises(OSError, match="no such model here"):
        await asyncio.wait_for(run, WAIT_SECONDS)

    assert ("embedder", "failed", "model_missing") in seen
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("127.0.0.1", crawl.crawler.ui_port))
