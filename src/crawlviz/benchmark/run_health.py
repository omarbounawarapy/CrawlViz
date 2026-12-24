"""What went wrong during a benchmark run, and whether the run still counts."""

import logging
from collections.abc import Awaitable, Callable, Sized
from dataclasses import dataclass, field
from typing import Any

from crawlviz.events import (
    EmptyScoreResultsEvent,
    PriorityCalculationFailedEvent,
    RequestFailedEvent,
    ScoringCompletedEvent,
    ScoringFailedEvent,
    StorageOperationFailedEvent,
)
from crawlviz.fetch import RetryStage

# Events that mean the run did not do what it claims, whatever happened next.
FAILURE_EVENTS = (PriorityCalculationFailedEvent, StorageOperationFailedEvent, RequestFailedEvent)
MAX_QUOTED_ERROR_CHARS = 120


class ErrorLog(logging.Handler):
    """Collects exceptions the pipelines log and swallow (worker safety nets)."""

    def __init__(self) -> None:
        super().__init__(logging.ERROR)
        self.records: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        if record.exc_info:
            self.records.append(f"{record.name}: {record.getMessage()}")


class HealthMonitor:
    """Counts what went wrong during a run. Subscribed like a pipeline.

    Two kinds of finding, kept apart on purpose:
      * run failures (``problems``): the benchmark did not execute the
        experiment it claims to have. The repeat is invalid and must not
        enter any statistic.
      * system behavior (``scoring_failures``, ``empty_results``): the LLM
        stage failed or answered nothing for a node, and the cascade handled
        it (the node was rescheduled and later scored). Part of the
        measurement; reported next to it.
    """

    def __init__(self) -> None:
        # Any: each handler takes the event types it is listed for.
        self.handlers: dict[type, Callable[[Any], Awaitable[None]]] = {
            ScoringFailedEvent: self._on_scoring_failed,
            EmptyScoreResultsEvent: self._on_empty_results,
            ScoringCompletedEvent: self._on_scoring_completed,
            **dict.fromkeys(FAILURE_EVENTS, self._on_failure),
        }
        self.errors = ErrorLog()
        self.failure_counts: dict[str, int] = {}
        self.empty: set[str] = set()
        self.scored: set[str] = set()
        self.failures_seen = 0
        self.empties_seen = 0

    @property
    def event_types(self) -> tuple[type, ...]:
        return tuple(self.handlers)

    async def put(self, event: Any) -> None:
        await self.handlers[type(event)](event)

    async def stop(self) -> None:
        """Nothing to stop; the broker tells every subscriber."""

    async def _on_failure(self, event: object) -> None:
        name = type(event).__name__
        self.failure_counts[name] = self.failure_counts.get(name, 0) + 1

    async def _on_scoring_failed(self, event: ScoringFailedEvent) -> None:
        self.failures_seen += 1

    async def _on_empty_results(self, event: EmptyScoreResultsEvent) -> None:
        self.empties_seen += 1
        self.empty.add(str(event.correlation_id))

    async def _on_scoring_completed(self, event: ScoringCompletedEvent) -> None:
        # An empty answer also completes (with no links) before its retry.
        node = str(event.correlation_id)
        if event.scored_links or node not in self.empty:
            self.scored.add(node)


@dataclass
class RunHealth:
    nodes_fetched: int = 0
    nodes_scored: int = 0
    scoring_failures: int = 0  # LLM stage raised; handled by retry (behavior)
    empty_results: int = 0  # LLM stage answered nothing; handled by retry (behavior)
    retries_exhausted: int = 0  # a node gave up scoring (run failure)
    status: str = "completed"  # completed | completed_early | failed
    reason: str = ""  # for completed_early: frontier_exhausted
    problems: list[str] = field(default_factory=list)  # run failures

    @property
    def valid(self) -> bool:
        return not self.problems


def assess(
    budget: int,
    fetched: Sized,
    monitor: HealthMonitor,
    retry: RetryStage,
    frontier_empty: bool = False,
) -> RunHealth:
    health = RunHealth(
        nodes_fetched=len(fetched),
        nodes_scored=len(monitor.scored),
        scoring_failures=monitor.failures_seen,
        empty_results=monitor.empties_seen,
    )
    exhausted = sum(
        1 for tries in retry._scoring_retry_counts.values() if tries > retry.max_scoring_retries
    )
    health.retries_exhausted = exhausted
    if len(fetched) < budget:
        if frontier_empty and not exhausted:
            # The policy ran out of pages it would admit. That is behaviour to
            # measure, not a failed run.
            health.status, health.reason = "completed_early", "frontier_exhausted"
        else:
            health.problems.append(
                f"stalled with work pending after {len(fetched)} of {budget} pages"
            )
    if exhausted:
        health.problems.append(
            f"{exhausted} node(s) gave up scoring after {retry.max_scoring_retries} retries"
        )
    for name in (event.__name__ for event in FAILURE_EVENTS):
        if name in monitor.failure_counts:
            health.problems.append(f"{monitor.failure_counts[name]} {name}")
    if monitor.errors.records:
        first = monitor.errors.records[0][:MAX_QUOTED_ERROR_CHARS]
        health.problems.append(
            f"{len(monitor.errors.records)} swallowed pipeline exception(s): {first}"
        )
    if health.problems:
        health.status = "failed"
    return health
