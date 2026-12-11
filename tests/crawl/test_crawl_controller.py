"""The crawl controller: one crawl at a time, its life states and how it ended."""

import asyncio
from pathlib import Path

import pytest

from crawlviz.config import RuntimePaths
from crawlviz.crawl import (
    CrawlAlreadyRunningError,
    CrawlController,
    Crawler,
    CrawlNotRunningError,
    new_crawl_id,
)


class _Crawl:
    def __init__(self, behaviour: Exception | None = None) -> None:
        self.behaviour = behaviour
        self.release = asyncio.Event()
        self.crawl_id = "demo-1"

    async def start(self) -> None:
        await self.release.wait()
        if self.behaviour is not None:
            raise self.behaviour


async def test_a_crawl_goes_from_idle_to_running_to_finished() -> None:
    controller = CrawlController()
    crawl = _Crawl()
    assert controller.state() == "idle"

    controller.start("demo.json", lambda: crawl)
    assert controller.state() == "starting"
    await asyncio.sleep(0)
    assert controller.state() == "running"

    crawl.release.set()
    assert controller.task is not None
    await controller.task
    assert controller.state() == "finished"
    assert controller.last_outcome is not None
    assert controller.last_outcome.crawl_id == "demo-1"


async def test_a_second_crawl_is_refused_while_one_runs() -> None:
    controller = CrawlController()
    crawl = _Crawl()
    controller.start("demo.json", lambda: crawl)
    with pytest.raises(CrawlAlreadyRunningError):
        controller.start("other.json", _Crawl)
    crawl.release.set()
    assert controller.task is not None
    await controller.task


async def test_a_crawl_that_cannot_be_built_ends_as_failed_without_its_error_text() -> None:
    controller = CrawlController()

    def build() -> _Crawl:
        raise ValueError("key=abc123")

    await controller.run("demo.json", build)

    outcome = controller.last_outcome
    assert outcome is not None and outcome.state == "failed"
    assert outcome.error_type == "ValueError"
    assert outcome.message is not None and "abc123" not in outcome.message


async def test_stopping_with_nothing_running_stops_nothing() -> None:
    result = await CrawlController().stop()
    assert (result.stopped, result.graceful) == (False, None)


async def test_a_crawl_that_cannot_be_built_keeps_the_id_it_was_started_with() -> None:
    controller = CrawlController()

    def build() -> _Crawl:
        raise ValueError("broken")

    controller.start("demo.json", build, crawl_id="demo-2")
    assert controller.crawl_id == "demo-2"
    assert controller.task is not None
    await controller.task

    assert controller.crawl_id is None
    assert controller.last_outcome is not None
    assert controller.last_outcome.crawl_id == "demo-2"


async def test_the_crawl_id_is_the_built_crawls_own_once_it_exists() -> None:
    controller = CrawlController()
    crawl = _Crawl()
    controller.start("demo.json", lambda: crawl, crawl_id="requested")
    await asyncio.sleep(0)
    assert controller.crawl_id == "demo-1"
    crawl.release.set()
    assert controller.task is not None
    await controller.task


def test_a_crawler_takes_the_id_it_is_given(tmp_path: Path) -> None:
    crawler = Crawler("wikiMD.json", paths=RuntimePaths.under(tmp_path), crawl_id="wikiMD-chosen")
    assert crawler.crawl_id == "wikiMD-chosen"


def test_a_new_crawl_id_starts_with_the_template_stem() -> None:
    assert new_crawl_id("wikiMD.json").startswith("wikiMD-")


async def test_status_reports_the_running_crawl_then_the_last_one() -> None:
    controller = CrawlController()
    assert controller.status().state == "idle"
    assert controller.status().crawl_id is None

    crawl = _Crawl()
    controller.start("demo.json", lambda: crawl, crawl_id="demo-1")
    starting = controller.status()
    assert (starting.running, starting.state, starting.crawl_id) == (True, "starting", "demo-1")

    crawl.release.set()
    assert controller.task is not None
    await controller.task
    ended = controller.status()
    assert (ended.running, ended.state, ended.crawl_id) == (False, "finished", "demo-1")
    assert ended.last_outcome is not None and ended.llm_calls is None


class _UnstoppableCrawl(_Crawl):
    """Refuses the polite stop, so the controller cancels it."""

    async def request_stop(self) -> bool:
        return False


async def test_begin_stop_returns_at_once_and_the_crawl_ends_stopped() -> None:
    controller = CrawlController(cancel_cleanup_seconds=1)
    controller.start("demo.json", _UnstoppableCrawl)
    await asyncio.sleep(0)

    with pytest.raises(CrawlNotRunningError):
        controller.begin_stop("another-crawl")
    controller.begin_stop("demo-1")
    controller.begin_stop("demo-1")
    assert controller.state() == "stopping"

    assert controller.stop_task is not None
    result = await controller.stop_task
    assert result.stopped and controller.state() == "stopped"


async def test_begin_stop_with_nothing_running_is_refused() -> None:
    with pytest.raises(CrawlNotRunningError) as raised:
        CrawlController().begin_stop("demo-1")
    assert raised.value.params == {"crawl_id": "demo-1"}
