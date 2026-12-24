"""What the status board is told about page requests, retries and robots.txt."""

import asyncio
import time
from typing import Any

import aiohttp
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from crawlviz.contracts import FetchFacts, RobotsFacts, SubsystemStatus
from crawlviz.fetch import RobotsPolicy
from crawlviz.fetch.fetch_status import NETWORK_ERRORS_IN_A_ROW, FetchStatus
from crawlviz.telemetry import StatusBoard


def answer(status: int) -> aiohttp.ClientResponseError:
    url = URL("http://a.test/")
    info = aiohttp.RequestInfo(url, "GET", CIMultiDictProxy(CIMultiDict()), url)
    return aiohttp.ClientResponseError(info, (), status=status)


def entry(board: StatusBoard, name: str) -> SubsystemStatus:
    return {str(key): value for key, value in board.snapshot().subsystems.items()}[name]


def test_requests_and_retries_are_counted() -> None:
    board = StatusBoard()
    status = FetchStatus(board)
    with status.request():
        seen = entry(board, "fetch").facts
        assert isinstance(seen, FetchFacts) and seen.in_flight == 1
    status.page_fetched("a.test")
    status.retry_queued()
    assert entry(board, "fetch").facts == FetchFacts(pages_fetched=1, retries_pending=1)
    status.retry_released()
    assert entry(board, "fetch").facts == FetchFacts(pages_fetched=1)
    assert entry(board, "fetch").state == "ready"


def test_a_host_that_asks_for_a_pause_shows_when_it_ends() -> None:
    board = StatusBoard()
    status = FetchStatus(board)
    for code, reason in ((429, "rate_limited"), (503, "backing_off")):
        status.request_failed("a.test", answer(code), pause_seconds=60)
        shown = entry(board, "fetch")
        assert (shown.state, shown.reason) == ("waiting", reason)
        assert shown.retry_at is not None
        assert 50 < shown.retry_at - time.time() <= 60
    status.page_fetched("a.test")
    assert entry(board, "fetch").state == "ready"


def test_lost_connections_in_a_row_are_a_network_problem_and_an_answer_ends_it() -> None:
    board = StatusBoard()
    status = FetchStatus(board)
    for _ in range(NETWORK_ERRORS_IN_A_ROW - 1):
        status.request_failed("a.test", ConnectionError("down"), 0)
    assert entry(board, "fetch").state == "ready"
    status.request_failed("b.test", ConnectionError("down"), 0)
    assert (entry(board, "fetch").state, entry(board, "fetch").reason) == (
        "failed",
        "network_errors",
    )
    status.request_failed("a.test", answer(404), 0)
    assert entry(board, "fetch").state == "ready"


class Robots:
    """Answers each host's robots.txt with a text or an error."""

    def __init__(self, hosts: dict[str, str | Exception]) -> None:
        self.hosts = hosts

    async def emit_request(self, params: dict[str, Any]) -> str:
        reply = self.hosts[URL(params["url"]).host or ""]
        if isinstance(reply, Exception):
            raise reply
        return reply

    async def close(self) -> None: ...


def test_robots_reports_hosts_read_hosts_closed_and_the_longest_delay() -> None:
    board = StatusBoard()
    hosts: dict[str, str | Exception] = {
        "a.test": "User-agent: *\nCrawl-delay: 2\n",
        "b.test": "User-agent: *\nCrawl-delay: 1\n",
    }
    policy = RobotsPolicy(Robots(hosts), "CrawlViz/1.0", status_reporter=board)

    async def visit(*names: str) -> None:
        for name in names:
            await policy.allowed(f"http://{name}/")

    asyncio.run(visit("a.test", "b.test"))
    assert entry(board, "robots").state == "ready"
    assert entry(board, "robots").facts == RobotsFacts(hosts_checked=2, crawl_delay_s=2)

    hosts["c.test"] = answer(500)
    asyncio.run(visit("c.test"))
    shown = entry(board, "robots")
    assert (shown.state, shown.reason) == ("waiting", "rules_unavailable")
    assert shown.facts == RobotsFacts(hosts_checked=2, hosts_blocked=1, crawl_delay_s=2)
    assert shown.retry_at is not None and shown.retry_at > time.time()
