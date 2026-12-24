"""What fetching tells the crawl's status board.

The fetch stage and the retry stage share one ``FetchStatus``: the first knows the requests,
the second the pages waiting to be asked for again.
"""

import time
from collections.abc import Iterator
from contextlib import contextmanager

from crawlviz.contracts import FetchFacts
from crawlviz.events import NullStatusReporter, StatusReporter
from crawlviz.fetch.http_failure import BACKOFF_STATUSES, HTTP_TOO_MANY_REQUESTS, status_of
from crawlviz.shared import REJECTION_ERROR_NAMES

# One lost request is ordinary; this many in a row, over all hosts, is a network problem.
NETWORK_ERRORS_IN_A_ROW = 3


class FetchStatus:
    """Reports the ``fetch`` subsystem of one crawl."""

    def __init__(self, reporter: StatusReporter | None = None) -> None:
        self._reporter = reporter or NullStatusReporter()
        self._in_flight = 0
        self._pages_fetched = 0
        self._retries_pending = 0
        self._network_errors = 0
        # Hosts that asked for a pause: when it ends (monotonic), and the status they sent.
        self._pauses: dict[str, tuple[float, int]] = {}

    def started(self) -> None:
        self._report()

    @contextmanager
    def request(self) -> Iterator[None]:
        """Counts one request as in flight. Its outcome is reported by what follows."""
        self._in_flight += 1
        self._report()
        try:
            yield
        finally:
            self._in_flight -= 1

    def page_fetched(self, host: str) -> None:
        self._pages_fetched += 1
        self._network_errors = 0
        self._pauses.pop(host, None)
        self._report()

    def request_failed(self, host: str, error: Exception, pause_seconds: float) -> None:
        """A request that ended in ``error``; ``pause_seconds`` is how long the crawl now
        holds off when the host asked for it."""
        status = status_of(error)
        if status is not None and status in BACKOFF_STATUSES:
            self._pauses[host] = (time.monotonic() + pause_seconds, status)
        if status is None and type(error).__name__ not in REJECTION_ERROR_NAMES:
            self._network_errors += 1
        else:
            self._network_errors = 0  # the host answered, or the page itself was refused
        self._report()

    def retry_queued(self) -> None:
        self._retries_pending += 1
        self._report()

    def retry_released(self) -> None:
        self._retries_pending -= 1
        self._report()

    def _report(self) -> None:
        now = time.monotonic()
        self._pauses = {host: pause for host, pause in self._pauses.items() if pause[0] > now}
        facts = FetchFacts(
            in_flight=self._in_flight,
            pages_fetched=self._pages_fetched,
            hosts_backing_off=len(self._pauses),
            retries_pending=self._retries_pending,
        )
        if self._network_errors >= NETWORK_ERRORS_IN_A_ROW:
            self._reporter.report("fetch", "failed", "network_errors", facts)
        elif self._pauses:
            until, status = min(self._pauses.values())
            reason = "rate_limited" if status == HTTP_TOO_MANY_REQUESTS else "backing_off"
            retry_at = time.time() + until - now
            self._reporter.report("fetch", "waiting", reason, facts, retry_at=retry_at)
        else:
            self._reporter.report("fetch", "ready", None, facts)
