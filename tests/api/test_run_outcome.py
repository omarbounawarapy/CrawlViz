"""A crawl that fails is recorded and reported by GET /status, never dropped."""

from collections.abc import Iterator
from functools import partial
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import crawl_launcher
from crawlviz.api import run as run_routes
from crawlviz.api.crawl_launcher import PreparedCrawl
from crawlviz.config.runtime_config import RuntimeConfig, default_runtime_config
from crawlviz.crawl import CrawlController, RunMode, resolve_run_mode
from crawlviz.telemetry import StatusBoard

CRAWL_ID = "wikiMD-20261107"


class _Crawler:
    """Stands in for Crawler: `start` runs `behaviour`."""

    behaviour: Exception | None = None

    def __init__(
        self,
        template_name: str,
        config: RuntimeConfig | None = None,
        seed: int | None = None,
        crawl_id: str | None = None,
        run_mode: RunMode | None = None,
    ) -> None:
        self.template_name = template_name

    async def start(self) -> None:
        if _Crawler.behaviour is not None:
            raise _Crawler.behaviour


@pytest.fixture(autouse=True)
def isolated_state(
    monkeypatch: pytest.MonkeyPatch, crawl_controller: CrawlController
) -> Iterator[None]:
    monkeypatch.setattr(crawl_launcher, "is_offline", lambda: False)
    monkeypatch.setattr(crawl_launcher, "Crawler", _Crawler)
    _Crawler.behaviour = None
    yield
    _Crawler.behaviour = None


def _status() -> dict[str, Any]:  # the parsed /status JSON body
    app = FastAPI()
    app.include_router(run_routes.router)
    status: dict[str, Any] = TestClient(app).get("/status").json()
    return status


async def _run(controller: CrawlController) -> None:
    live = resolve_run_mode(offline=False)
    prepared = PreparedCrawl("wikiMD.json", default_runtime_config(), None, live)
    build = partial(crawl_launcher.build_crawler, prepared, CRAWL_ID)
    await controller.run("wikiMD.json", build)


async def test_failed_crawl_is_reported_with_a_plain_message(
    crawl_controller: CrawlController,
) -> None:
    _Crawler.behaviour = ValueError("secret=abc123 in https://example.org/?key=abc123")

    await _run(crawl_controller)

    status = _status()
    assert status["last_outcome"] == "failed"
    assert status["last_error"]["error_type"] == "ValueError"
    message = status["last_error"]["message"]
    assert "wikiMD.json" in message and "start the crawl again" in message
    assert "abc123" not in message


async def test_finished_crawl_has_no_error(crawl_controller: CrawlController) -> None:
    await _run(crawl_controller)

    assert _status()["last_outcome"] == "finished"
    assert _status()["last_error"] is None


async def test_crawl_ended_by_a_stop_request_is_reported_as_stopped(
    crawl_controller: CrawlController,
) -> None:
    crawl_controller.stop_requested = True

    await _run(crawl_controller)

    assert _status()["last_outcome"] == "stopped"


async def test_the_crawl_id_and_final_board_are_kept_after_the_crawl_ends(
    monkeypatch: pytest.MonkeyPatch, crawl_controller: CrawlController
) -> None:
    class _ReportingCrawler(_Crawler):
        def __init__(self, template_name: str, **kwargs: Any) -> None:
            super().__init__(template_name, **kwargs)
            self.crawl_id = CRAWL_ID
            self.status_board = StatusBoard()

        async def start(self) -> None:
            self.status_board.report("fetch", "waiting", "backing_off")

    monkeypatch.setattr(crawl_launcher, "Crawler", _ReportingCrawler)

    await _run(crawl_controller)

    status = _status()
    assert status["crawl_id"] == CRAWL_ID
    assert status["board"]["subsystems"]["fetch"]["reason"] == "backing_off"
