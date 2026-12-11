"""The crawl controller: one crawl at a time, its life states and how it ended."""

import asyncio

import pytest

from crawlviz.crawl import CrawlAlreadyRunningError, CrawlController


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
