"""PATCH /api/v2/crawls/{crawl_id}/settings changes the running crawl, for this crawl only
or for later ones too, and tells the feed what changed."""

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import httpx
import pytest
import pytest_asyncio
from fastapi import FastAPI

from crawlviz.api import config, crawls
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths
from crawlviz.crawl import CrawlController, Crawler
from crawlviz.events import BasePipeline
from crawlviz.telemetry import TelemetryBridge
from crawlviz.telemetry.crawl_state_snapshot import CrawlStateSnapshot

CRAWL_ID = "crawl_1"


class _FetchStage(BasePipeline):
    """A stage with the fields and the workers a live change reaches, and no work to do."""

    def __init__(self) -> None:
        super().__init__(max_concurrency=1)
        self.queue: asyncio.Queue[Any] = asyncio.Queue()
        self.min_delay = 1.0

    async def _process(self, item: Any, worker_id: int) -> None:
        return None


async def _until_cancelled() -> None:
    await asyncio.Event().wait()


class _Feed:
    def __init__(self) -> None:
        self.sent: list[dict[str, Any]] = []

    async def broadcast(self, message: dict[str, Any]) -> None:
        self.sent.append(message)

    async def stop(self) -> None:
        pass


@pytest.fixture
def paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> RuntimePaths:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(crawls, "default_runtime_paths", lambda: paths)
    return paths


@pytest.fixture
def feed() -> _Feed:
    return _Feed()


@pytest_asyncio.fixture
async def stage(crawl_controller: CrawlController, feed: _Feed) -> AsyncIterator[_FetchStage]:
    """The fetch stage of the crawl the controller runs."""
    crawler = Crawler("x.json", crawl_id=CRAWL_ID)
    stage = _FetchStage()
    crawler._pipelines = {"requests": stage}
    crawler._telemetry = TelemetryBridge(CrawlStateSnapshot(), feed)
    crawl_controller.crawl = crawler
    crawl_controller.task = asyncio.create_task(_until_cancelled())
    yield stage
    crawl_controller.task.cancel()


async def _send(method: str, path: str, body: dict[str, Any] | None = None) -> httpx.Response:
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(crawls.router)
    app.include_router(config.router)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        return await client.request(method, path, json=body)


async def _change(values: dict[str, Any], crawl_id: str = CRAWL_ID, **more: Any) -> httpx.Response:
    return await _send("PATCH", f"/api/v2/crawls/{crawl_id}/settings", {"values": values, **more})


async def test_a_change_for_this_crawl_reaches_the_stage_and_is_not_saved(
    stage: _FetchStage, paths: RuntimePaths
) -> None:
    reply = await _change({"fetch": {"min_delay": 3}})

    assert reply.status_code == 200
    assert reply.json() == {
        "changes": [{"path": "fetch.min_delay", "old": 1.0, "new": 3.0, "unit": "s"}],
        "persisted": False,
    }
    assert stage.min_delay == 3
    assert not paths.settings_file.exists()


async def test_a_change_for_later_crawls_too_is_saved(
    stage: _FetchStage, paths: RuntimePaths
) -> None:
    reply = await _change({"fetch": {"min_delay": 3}}, persist=True)

    assert reply.json()["persisted"] is True
    assert stage.min_delay == 3
    assert json.loads(paths.settings_file.read_text())["fetch"] == {"min_delay": 3.0}


async def test_the_settings_that_can_change_are_given_with_the_values_of_this_crawl(
    stage: _FetchStage, paths: RuntimePaths
) -> None:
    await _change({"fetch": {"min_delay": 3}})

    reply = await _send("GET", f"/api/v2/crawls/{CRAWL_ID}/settings")

    values = reply.json()["values"]
    assert values["fetch"]["min_delay"] == 3
    # Only the fetch stage is part of this run.
    assert list(values["pipelines"]) == ["fetch"]
    assert "user_agent" not in values["fetch"]


async def test_the_feed_says_what_changed_and_nothing_when_nothing_did(
    stage: _FetchStage, paths: RuntimePaths, feed: _Feed
) -> None:
    await _change({"fetch": {"min_delay": 3}})
    await _change({"fetch": {"min_delay": 3}})

    [message] = feed.sent
    assert message["type"] == "SETTINGS_CHANGED"
    assert message["changes"] == [{"path": "fetch.min_delay", "old": 1.0, "new": 3.0, "unit": "s"}]


@pytest.mark.parametrize(
    ("values", "refusal"),
    [
        ({"fetch": {"min_delay": -1}}, ("settings_invalid", "fetch.min_delay")),
        ({"fetch": {"user_agent": "x"}}, ("setting_not_live", None)),
    ],
)
async def test_a_refused_value_changes_and_saves_nothing(
    stage: _FetchStage,
    paths: RuntimePaths,
    feed: _Feed,
    values: dict[str, Any],
    refusal: tuple[str, str | None],
) -> None:
    reply = await _change(values, persist=True)

    assert reply.status_code == 422
    error = reply.json()["error"]
    assert (error["code"], error["field"]) == refusal
    assert stage.min_delay == 1
    assert not paths.settings_file.exists()
    assert feed.sent == []


async def test_a_crawl_that_is_not_running_cannot_be_changed(
    stage: _FetchStage, paths: RuntimePaths
) -> None:
    reply = await _change({"fetch": {"min_delay": 3}}, crawl_id="another")

    assert (reply.status_code, reply.json()["error"]["code"]) == (409, "crawl_not_running")
    assert stage.min_delay == 1


async def test_a_damaged_settings_file_is_reported_after_the_crawl_took_the_change(
    stage: _FetchStage, paths: RuntimePaths
) -> None:
    paths.settings_file.write_text("{", encoding="utf-8")

    reply = await _change({"fetch": {"min_delay": 3}}, persist=True)

    assert (reply.status_code, reply.json()["error"]["code"]) == (500, "settings_file_unreadable")
    assert reply.json()["error"]["message"].startswith("The running crawl has the change")
    assert stage.min_delay == 3


@pytest.mark.parametrize("path", ["/config/live", f"/api/v2/crawls/{CRAWL_ID}/settings"])
async def test_workers_can_be_added_while_the_stage_runs(
    stage: _FetchStage, paths: RuntimePaths, path: str
) -> None:
    running = asyncio.create_task(stage.start())
    await asyncio.sleep(0)

    reply = await _send("PATCH", path, {"values": {"pipelines": {"fetch": {"workers": 3}}}})

    assert reply.status_code == 200
    assert len(stage.workers) == 3
    await stage.stop()
    await asyncio.wait_for(running, 5)
