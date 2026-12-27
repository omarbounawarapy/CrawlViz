"""Queue depths of a running crawl: what the Pipelines picture shows while a crawl runs."""

import asyncio
from types import SimpleNamespace
from typing import Any, cast

from crawlviz.crawl import Crawler


def _stage(maxsize: int = 0, items: int = 0) -> SimpleNamespace:
    queue: asyncio.Queue[int] = asyncio.Queue(maxsize=maxsize)
    for i in range(items):
        queue.put_nowait(i)
    return SimpleNamespace(queue=queue)


def _crawler(**stages: SimpleNamespace) -> Crawler:
    return cast(Crawler, SimpleNamespace(_pipelines=stages))


def test_queue_depths_name_each_stage_by_its_setting() -> None:
    fake = _crawler(
        requests=_stage(maxsize=10, items=3),
        debug=_stage(items=2),
        logging=_stage(items=5),  # not a settings stage, so not reported
    )
    depths = Crawler.queue_depths(fake)
    assert depths["fetch"] == {"size": 3, "max": 10}
    assert depths["debug_log"] == {"size": 2, "max": None}
    assert "logging" not in depths


def test_queue_depths_is_empty_before_a_crawl_has_pipelines() -> None:
    assert Crawler.queue_depths(_crawler()) == {}


def test_status_reports_queues_only_while_running(crawl_controller: Any) -> None:
    from crawlviz.api import run as run_routes

    class Running:
        def queue_depths(self) -> dict[str, Any]:
            return {"fetch": {"size": 1, "max": None}}

    crawl_controller.crawl = Running()
    crawl_controller.task = SimpleNamespace(done=lambda: False)
    assert run_routes.crawl_status()["queues"] == {"fetch": {"size": 1, "max": None}}

    crawl_controller.task = SimpleNamespace(done=lambda: True)
    assert run_routes.crawl_status()["queues"] is None
