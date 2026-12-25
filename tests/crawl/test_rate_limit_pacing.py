"""FetchStage paces requests per host, even with several workers."""

import asyncio
import time
from typing import Any

from crawlviz.crawl import EventBroker
from crawlviz.fetch import FetchConfig, FetchStage
from crawlviz.shared import Domain, Node

MIN_DELAY = 0.05
# Timer granularity: a request this far ahead of its slot still counts as on time.
TOLERANCE = 0.01


class TimingFetcher:
    """Records when each URL was requested."""

    def __init__(self) -> None:
        self.times: dict[str, list[float]] = {}

    async def emit_request(self, params: dict[str, Any]) -> str:
        self.times.setdefault(params["url"].split("/")[2], []).append(time.monotonic())
        return "<html></html>"

    async def close(self) -> None:
        pass


def make_node(node_id: int, host: str) -> Node:
    domain = Domain("test", f"http://{host}", ".//a")
    return Node(node_id, url=f"http://{host}/p{node_id}", domain=domain)


async def fetch_all(nodes: list[Node], workers: int) -> dict[str, list[float]]:
    fetcher = TimingFetcher()
    pipeline = FetchStage(
        EventBroker(),
        fetcher,
        FetchConfig(min_delay=MIN_DELAY, jitter_max=0, respect_robots=False),
        max_concurrency=workers,
    )
    for node in nodes:
        await pipeline.queue.put(node)
    task = asyncio.create_task(pipeline.start())
    deadline = time.monotonic() + 5
    while sum(map(len, fetcher.times.values())) < len(nodes) and time.monotonic() < deadline:
        await asyncio.sleep(0.01)
    await pipeline.stop()
    await task
    return fetcher.times


async def test_concurrent_workers_keep_the_delay_between_requests_to_one_host() -> None:
    nodes = [make_node(i, "a.test") for i in range(4)]
    started = time.monotonic()
    times = sorted((await fetch_all(nodes, workers=4))["a.test"])
    assert len(times) == 4
    # Each request has its own slot, one delay after the last. A busy machine can send one
    # late, which shortens the gap to the next, but never lets one go before its slot.
    for slot, sent in enumerate(times):
        assert sent >= started + slot * MIN_DELAY - TOLERANCE


async def test_different_hosts_do_not_wait_for_each_other() -> None:
    nodes = [make_node(0, "a.test"), make_node(1, "b.test")]
    times = await fetch_all(nodes, workers=2)
    assert abs(times["a.test"][0] - times["b.test"][0]) < MIN_DELAY
