"""The /api/v2 crawl routes: status, start and stop, with errors in the one reply shape."""

import asyncio
import json
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from crawlviz.api import crawl_launcher
from crawlviz.api.crawls import router
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths
from crawlviz.crawl import CrawlController, CrawlOutcome

GOOD_BLUEPRINT = json.loads(Path("templates/wikiMD.json").read_text(encoding="utf-8"))


class _HeldCrawl:
    """A crawl that runs until it is cancelled and refuses the polite stop."""

    def __init__(self, crawl_id: str) -> None:
        self.crawl_id = crawl_id

    async def start(self) -> None:
        await asyncio.Event().wait()

    async def request_stop(self) -> bool:
        return False


def _app() -> FastAPI:
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(router)
    return app


def _client() -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=_app())
    return httpx.AsyncClient(transport=transport, base_url="http://localhost")


@pytest.fixture
def templates(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    folder = tmp_path / "templates"
    folder.mkdir()
    (folder / "wikiMD.json").write_text(json.dumps(GOOD_BLUEPRINT), encoding="utf-8")
    monkeypatch.setattr(crawl_launcher, "TEMPLATES_DIR", str(folder))
    monkeypatch.setattr(
        crawl_launcher, "default_runtime_paths", lambda: RuntimePaths.under(tmp_path)
    )
    monkeypatch.setattr(crawl_launcher, "is_offline", lambda: True)
    monkeypatch.setattr(
        crawl_launcher,
        "build_crawler",
        lambda prepared, crawl_id: _HeldCrawl(crawl_id),
    )
    return folder


async def test_status_before_any_crawl_is_idle(crawl_controller: CrawlController) -> None:
    async with _client() as client:
        response = await client.get("/api/v2/status")
    assert response.status_code == 200
    assert response.json() == {
        "state": "idle",
        "crawl_id": None,
        "run_mode": None,
        "board": None,
        "pages": None,
        "llm_calls": None,
        "queues": None,
        "stream_url": None,
        "outcome": None,
    }


async def test_status_has_the_page_counts_and_mode_while_the_crawl_runs_and_after_it_ends(
    crawl_controller: CrawlController,
) -> None:
    counts = {"found": 12, "fetched": 5}

    class CountingCrawl(_HeldCrawl):
        run_mode = "cached"

        def page_counts(self) -> dict[str, int]:
            return counts

    crawl_controller.start("wikiMD.json", lambda: CountingCrawl("wikiMD-1"), "wikiMD-1")
    await asyncio.sleep(0)
    async with _client() as client:
        running = (await client.get("/api/v2/status")).json()
        assert (running["pages"], running["run_mode"]) == (counts, "cached")

        assert crawl_controller.task is not None
        crawl_controller.task.cancel()
        await asyncio.wait({crawl_controller.task})
        status = (await client.get("/api/v2/status")).json()
    assert (status["state"], status["pages"]) == ("stopped", counts)
    assert status["run_mode"] == "cached"


async def test_status_gives_the_feed_address_of_the_running_crawl_only(
    crawl_controller: CrawlController,
) -> None:
    class CrawlOnItsOwnPort(_HeldCrawl):
        ui_port = 9123

    crawl_controller.start("wikiMD.json", lambda: CrawlOnItsOwnPort("wikiMD-1"), "wikiMD-1")
    await asyncio.sleep(0)
    async with _client() as client:
        assert (await client.get("/api/v2/status")).json()["stream_url"] == "ws://localhost:9123"

        assert crawl_controller.task is not None
        crawl_controller.task.cancel()
        await asyncio.wait({crawl_controller.task})
        assert (await client.get("/api/v2/status")).json()["stream_url"] is None


async def test_status_says_why_the_last_crawl_failed(crawl_controller: CrawlController) -> None:
    crawl_controller.last_outcome = CrawlOutcome(
        "wikiMD.json", "failed", "ValueError", "The crawl stopped.", crawl_id="wikiMD-1"
    )
    async with _client() as client:
        body = (await client.get("/api/v2/status")).json()
    assert (body["state"], body["crawl_id"]) == ("failed", "wikiMD-1")
    assert body["outcome"] == {
        "state": "failed",
        "failure": {"error_type": "ValueError", "message": "The crawl stopped."},
    }


async def test_a_crawl_starts_runs_and_stops_through_v2(
    templates: Path, crawl_controller: CrawlController
) -> None:
    crawl_controller.cancel_cleanup_seconds = 1
    async with _client() as client:
        started = await client.post("/api/v2/crawls", json={"blueprint_file": "wikiMD.json"})
        assert started.status_code == 202
        crawl_id = started.json()["crawl_id"]
        assert crawl_id.startswith("wikiMD-")
        await asyncio.sleep(0)

        status = (await client.get("/api/v2/status")).json()
        assert (status["state"], status["crawl_id"]) == ("running", crawl_id)

        again = await client.post("/api/v2/crawls", json={"blueprint_file": "wikiMD.json"})
        assert again.status_code == 409
        assert again.json()["error"]["code"] == "crawl_already_running"

        stopped = await client.post(f"/api/v2/crawls/{crawl_id}/stop")
        assert stopped.status_code == 202
        assert stopped.json() == {"crawl_id": crawl_id}

        assert crawl_controller.stop_task is not None
        await crawl_controller.stop_task
        status = (await client.get("/api/v2/status")).json()
        assert (status["state"], status["crawl_id"]) == ("stopped", crawl_id)
        assert status["outcome"] == {"state": "stopped", "failure": None}


async def test_stopping_a_crawl_that_is_not_running_is_refused(
    crawl_controller: CrawlController,
) -> None:
    async with _client() as client:
        response = await client.post("/api/v2/crawls/wikiMD-1/stop")
    assert response.status_code == 409
    error = response.json()["error"]
    assert (error["code"], error["params"]) == ("crawl_not_running", {"crawl_id": "wikiMD-1"})


async def test_an_unknown_blueprint_is_refused_with_its_code(
    templates: Path, crawl_controller: CrawlController
) -> None:
    async with _client() as client:
        response = await client.post("/api/v2/crawls", json={"blueprint_file": "nope.json"})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "blueprint_not_found"


async def test_a_malformed_request_names_the_field_and_echoes_nothing(
    crawl_controller: CrawlController,
) -> None:
    async with _client() as client:
        response = await client.post(
            "/api/v2/crawls", json={"blueprint_file": "wikiMD.json", "key": "sk-live-secret"}
        )
    assert response.status_code == 422
    error = response.json()["error"]
    assert (error["code"], error["field"]) == ("request_invalid", "key")
    assert "sk-live-secret" not in response.text


def test_each_route_names_its_client_function() -> None:
    operation_ids = {
        operation["operationId"]
        for path in _app().openapi()["paths"].values()
        for operation in path.values()
    }
    assert operation_ids == {
        "fetchStatus",
        "startCrawl",
        "checkCrawlStart",
        "rerunCrawl",
        "fetchRunInputs",
        "stopCrawl",
        "changeCrawlSettings",
        "fetchCrawlSettings",
    }
