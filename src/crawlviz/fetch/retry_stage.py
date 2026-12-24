import asyncio
import logging
from typing import Any

from crawlviz.events import (
    BasePipeline,
    EmptyScoreResultsEvent,
    RequestFailedEvent,
    RetryOperationFailedEvent,
    ScoreRescheduledEvent,
    ScoringFailedEvent,
)
from crawlviz.fetch.fetch_stage import FetchStage
from crawlviz.fetch.fetch_status import FetchStatus
from crawlviz.fetch.http_failure import is_permanent_failure
from crawlviz.fetch.robots import ROBOTS_DISALLOWED, ROBOTS_UNREADABLE
from crawlviz.shared import (
    REJECTION_ERROR_NAMES,
    BackgroundTasks,
    EventEmitter,
    Node,
    describe_error,
)

logger = logging.getLogger(__name__)

NOT_RETRIED = REJECTION_ERROR_NAMES | {ROBOTS_DISALLOWED, ROBOTS_UNREADABLE}


class RetryStage(BasePipeline):
    """Reacts to soft scoring failures and page-fetch failures by
    demoting and rescheduling the affected node, rather than dropping it
    from the crawl outright.

    Args:
        event_broker: The crawl's EventBroker.
        requests_pipeline: The live FetchStage instance. Required for
            RequestFailedEvent handling to actually retry -- without it,
            failures are logged but the node is not requeued.
        max_request_retries: How many times a single node may be requeued
            after a page-fetch failure before it's given up on.
    """

    def __init__(
        self,
        event_broker: EventEmitter,
        requests_pipeline: FetchStage | None = None,
        max_queue_size: int = 0,
        max_concurrency: int = 1,
        max_request_retries: int = 3,
        max_scoring_retries: int = 3,
        retry_base_delay: float = 2.0,
        retry_growth: float = 2.0,
        empty_score_demotion: float = 5,
        fetch_retry_demotion: float = 2,
        fetch_status: FetchStatus | None = None,
    ):
        super().__init__(max_concurrency=max_concurrency)
        self.event_broker = event_broker
        self._fetch_status = fetch_status or FetchStatus()
        self.requests_pipeline = requests_pipeline
        self.max_request_retries = max_request_retries
        self.max_scoring_retries = max_scoring_retries
        self.retry_base_delay = retry_base_delay
        self.retry_growth = retry_growth
        self.empty_score_demotion = empty_score_demotion
        self.fetch_retry_demotion = fetch_retry_demotion
        self._scoring_retry_counts: dict[int, int] = {}
        self._pending = BackgroundTasks()  # delayed requeues; the benchmark runner reads it
        # Per-node retry attempt counter, keyed by node id.
        self._retry_counts: dict[int, int] = {}

        self.queue = asyncio.Queue(maxsize=max_queue_size)

        self.handlers = {
            RequestFailedEvent: self._on_request_failed,
            EmptyScoreResultsEvent: self._on_empty_score_results,
            ScoringFailedEvent: self._on_scoring_failed,
        }

    async def _process(self, event: Any, worker_id: int) -> None:
        try:
            handler = self.handlers.get(type(event))
            if handler:
                await handler(event)
        except Exception as e:
            await self.event_broker.emit(
                RetryOperationFailedEvent(
                    correlation_id=getattr(event, "correlation_id", None),
                    stage="WORKER",
                    error_type=type(e).__name__,
                    error_message=describe_error(e),
                )
            )

    async def _on_empty_score_results(self, event: EmptyScoreResultsEvent) -> None:
        """Demote and reschedule a node whose LLM call returned no usable
        scores, under the same cap and backoff as a scoring failure."""
        await self._reschedule_scoring(
            event.node, "empty LLM result", "EmptyScoreResults", demote=self.empty_score_demotion
        )

    async def _on_scoring_failed(self, event: ScoringFailedEvent) -> None:
        """Reschedule a node whose scoring raised (e.g. an LLM call failed),
        up to `max_scoring_retries`, instead of dropping it from the crawl."""
        await self._reschedule_scoring(event.node, event.error_message, event.error_type)

    async def _reschedule_scoring(
        self, node: Node, reason: str, error_type: str, demote: float = 0
    ) -> None:
        node_id = node.get_id()
        attempts = self._scoring_retry_counts.get(node_id, 0) + 1
        self._scoring_retry_counts[node_id] = attempts

        if attempts > self.max_scoring_retries:
            logger.warning(
                "Node %s exceeded max scoring retries (%d) after %s: %s -- giving up",
                node_id,
                self.max_scoring_retries,
                error_type,
                reason,
            )
            return

        if demote:
            node.decrease_priority(demote)

        async def _reschedule() -> None:
            await asyncio.sleep(self.retry_base_delay * self.retry_growth ** (attempts - 1))
            await self.event_broker.emit(
                ScoreRescheduledEvent(correlation_id=str(node_id), node=node)
            )

        # Delayed in the background so the retry worker isn't blocked.
        self._pending.spawn(_reschedule(), name=f"retry-reschedule-{node_id}")

    @property
    def has_pending_work(self) -> bool:
        """Also true while a delayed requeue or reschedule is waiting."""
        return super().has_pending_work or len(self._pending) > 0

    async def stop(self) -> None:
        # A requeue still waiting out its delay has nothing to rejoin once the crawl ends.
        await self._pending.cancel_all()
        await super().stop()

    async def _on_request_failed(self, event: RequestFailedEvent) -> None:
        """Requeue a node whose page fetch failed, up to `max_request_retries`.

        Requeues directly onto FetchStage's own queue (bypassing the
        broker) rather than re-emitting NodeAddedEvent, since NodeAddedEvent
        also fans out to ScoreStage/StopController/etc., which would
        incorrectly treat a network retry as a brand-new node.
        """
        node = event.node
        node_id = node.get_id()
        if event.error_type in NOT_RETRIED:
            # A decision about the page (robots.txt, address, size, type), so asking again
            # would get the same answer. An unreadable robots.txt is read again only after
            # FAILED_READ_RETRY_SECONDS, longer than the retries here would wait.
            node.fail()
            return
        if is_permanent_failure(event.status_code):
            # The site answered 404, 403, 410 or another 4xx that will not change.
            logger.info(
                "Node %s failed with HTTP %s: %s -- not retrying",
                node_id,
                event.status_code,
                event.error_message,
            )
            node.fail()
            return

        attempts = self._retry_counts.get(node_id, 0) + 1
        self._retry_counts[node_id] = attempts

        if attempts > self.max_request_retries:
            logger.warning(
                "Node %s exceeded max retries (%d) after %s: %s -- giving up",
                node_id,
                self.max_request_retries,
                event.error_type,
                event.error_message,
            )
            node.fail()
            return

        fetch_stage = self.requests_pipeline
        if fetch_stage is None:
            logger.warning(
                "RequestFailedEvent for node %s but RetryStage has no "
                "requests_pipeline wired in -- cannot retry (%s: %s)",
                node_id,
                event.error_type,
                event.error_message,
            )
            node.fail()
            return

        node.decrease_priority(self.fetch_retry_demotion)
        logger.info(
            "Retrying node %s (attempt %d/%d) after %s: %s",
            node_id,
            attempts,
            self.max_request_retries,
            event.error_type,
            event.error_message,
        )

        async def _requeue() -> None:
            await asyncio.sleep(self.retry_base_delay * self.retry_growth ** (attempts - 1))
            self._fetch_status.retry_released()
            await fetch_stage.queue.put(node)

        self._fetch_status.retry_queued()
        self._pending.spawn(_requeue(), name=f"retry-requeue-{node_id}")
