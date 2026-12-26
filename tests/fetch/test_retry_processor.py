"""RetryStage: scoring failures are rescheduled, and fetch retries are delayed."""

import asyncio
from typing import Any, cast

from crawlviz.events import RequestFailedEvent, ScoreRescheduledEvent, ScoringFailedEvent
from crawlviz.fetch import FetchStage, RetryConfig, RetryStage
from crawlviz.shared import Domain, Node

SITE = Domain("x", "http://x.test", "//a")


def a_node() -> Node:
    return Node(1, url="http://x.test/a", domain=SITE)


class FakeBroker:
    def __init__(self) -> None:
        self.emitted: list[Any] = []

    async def emit(self, event: object) -> None:
        self.emitted.append(event)


class FakeRequests:
    def __init__(self) -> None:
        self.queue: asyncio.Queue[Node] = asyncio.Queue()


def make(**settings: Any) -> tuple[RetryStage, FakeBroker, FakeRequests]:
    broker, reqs = FakeBroker(), FakeRequests()
    rp = RetryStage(
        broker,
        RetryConfig(base_delay=0.01, **settings),
        max_concurrency=1,
        requests_pipeline=cast(FetchStage, reqs),
    )
    return rp, broker, reqs


def scoring_failed(node: Node) -> ScoringFailedEvent:
    return ScoringFailedEvent(
        correlation_id="1", node=node, stage="SCORING_SERVICE", error_type="E", error_message="m"
    )


async def test_scoring_failure_is_rescheduled() -> None:
    rp, broker, _ = make()
    node = a_node()
    await rp._process(scoring_failed(node), 0)
    await asyncio.gather(*rp._pending)
    assert [type(e) for e in broker.emitted] == [ScoreRescheduledEvent]
    assert broker.emitted[0].node is node


async def test_scoring_failure_gives_up_after_max_retries() -> None:
    rp, broker, _ = make(max_scoring_retries=2)
    node = a_node()
    for _ in range(4):
        await rp._process(scoring_failed(node), 0)
    await asyncio.gather(*rp._pending)
    assert len(broker.emitted) == 2


async def test_request_retry_is_delayed_not_immediate() -> None:
    rp, _, reqs = make()
    node = a_node()
    await rp._process(
        RequestFailedEvent(correlation_id="1", node=node, error_type="E", error_message="502"),
        0,
    )
    assert reqs.queue.empty()
    await asyncio.gather(*rp._pending)
    assert reqs.queue.get_nowait() is node


class FailableNode(Node):
    def __init__(self) -> None:
        super().__init__(1, url="http://x.test/a", domain=SITE)
        self.failed = False

    def fail(self) -> None:
        self.failed = True


async def test_request_the_fetch_policy_refused_is_not_retried() -> None:
    refusals = ("BlockedAddressError", "ResponseTooLargeError", "UnsupportedContentTypeError")
    for error_type in refusals:
        rp, _, reqs = make()
        node = FailableNode()
        await rp._process(
            RequestFailedEvent(
                correlation_id="1", node=node, error_type=error_type, error_message="refused"
            ),
            0,
        )
        await asyncio.gather(*rp._pending)
        assert node.failed and reqs.queue.empty()


HTTP_FORBIDDEN = 403
HTTP_NOT_FOUND = 404
HTTP_GONE = 410
HTTP_REQUEST_TIMEOUT = 408
HTTP_TOO_MANY_REQUESTS = 429
HTTP_BAD_GATEWAY = 502


def http_failed(node: FailableNode, status: int | None) -> RequestFailedEvent:
    return RequestFailedEvent(
        correlation_id="1",
        node=node,
        error_type="ClientResponseError",
        error_message="m",
        status_code=status,
    )


async def test_permanent_client_errors_are_not_retried() -> None:
    for status in (HTTP_FORBIDDEN, HTTP_NOT_FOUND, HTTP_GONE):
        rp, _, reqs = make()
        node = FailableNode()
        await rp._process(http_failed(node, status), 0)
        await asyncio.gather(*rp._pending)
        assert node.failed
        assert reqs.queue.empty()


async def test_timeouts_and_rate_limits_and_server_errors_are_retried() -> None:
    for status in (HTTP_REQUEST_TIMEOUT, HTTP_TOO_MANY_REQUESTS, HTTP_BAD_GATEWAY, None):
        rp, _, reqs = make()
        node = FailableNode()
        await rp._process(http_failed(node, status), 0)
        await asyncio.gather(*rp._pending)
        assert not node.failed
        assert reqs.queue.get_nowait() is node
