"""
TelemetryBridge
================
EventBroker-facing component of the UI integration layer. Supersedes
UIEventTranslator (V1) -- same role, same invariants, much wider coverage.

Responsibilities (exactly these, nothing more):
  1. Receive a domain event via put().
  2. Update CrawlStateSnapshot to reflect the new state.
  3. Build and return zero or more strictly typed UI message dicts.
  4. Call UIWebSocketGateway.broadcast() with each of them.

Design invariants (unchanged from V1):
  - No queue.  No worker loop.  No asyncio.gather.
  - put() is the only entry point — called directly by the EventBroker
    dispatcher (already inside an asyncio.create_task).
  - Never emits events back into the EventBroker.
  - Never calls other pipelines.
  - All handler methods are synchronous; only put() and the broadcast
    call are async, which is the minimum required.

Why this file exists
--------------------
An audit of every event this backend emits against every place it's
subscribed found that roughly a third of it reaches no consumer at all,
and of what IS consumed, only seven event types out of ~45 ever reached
the browser. Almost everything the V2 UI needs (pipeline throughput and
latency, which candidates the scoring cascade rejected or trusted without
an LLM call, the full NLP+LLM breakdown behind a node's score, pipeline
errors) was already being computed. This class is the fix: it is wired to
a much larger slice of the event graph and forwards it, still translating
domain events into the same kind of small, typed UI messages V1 used, just
covering the stages V1 didn't.

Message types this bridge produces
-----------------------------------
Unchanged from V1 (see docs/crawl_messages.ts):
    SNAPSHOT_FULL (via gateway, not this class), NODE_ADDED,
    NODE_STATE_CHANGED, NODE_EXPANDED, CRAWL_STOPPED

New in V2 (see docs/crawl_messages.ts):
    PIPELINE_EVENT       -- one pipeline stage's lifecycle tick
    CANDIDATE_EVALUATED  -- links the cascade evaluated but did not (all)
                            promote to a node -- the "what didn't happen" signal
    NODE_SCORED_DETAIL   -- the cascade's full explanation for one node's score
    NODE_ERROR           -- a pipeline failure, tied to a node where possible
    SUBSYSTEM_STATUS     -- one subsystem's status entry changed (not from an event:
                            from the status board, see watch_status)
    SETTINGS_CHANGED     -- settings of the running crawl changed (the crawler sends it)
"""

from __future__ import annotations

import logging
import time
from functools import partial
from typing import Any, Callable, Dict, Optional, Protocol

from crawlviz.contracts import (
    SettingChange,
    SettingsChangedMessage,
    SubsystemStatus,
    SubsystemStatusMessage,
)
from crawlviz.telemetry.crawl_state_snapshot import CrawlStateSnapshot
from crawlviz.telemetry.export_translators import EXPORT_TRANSLATORS
from crawlviz.telemetry.node_translators import NODE_TRANSLATORS
from crawlviz.telemetry.scoring_translators import SCORING_TRANSLATORS
from crawlviz.telemetry.stage_translators import (
    EXTRACTION_TRANSLATORS,
    FAILURE_TRANSLATORS,
    FILTERING_TRANSLATORS,
    PRIORITY_TRANSLATORS,
    REQUEST_TRANSLATORS,
    TRANSFORMATION_TRANSLATORS,
)
from crawlviz.telemetry.status_board import StatusBoard
from crawlviz.telemetry.status_observer import StatusObserver

log = logging.getLogger("ui_bridge.telemetry")


class Broadcaster(Protocol):
    """Sends UI messages to the connected clients: the UI gateway, or a recorder around it."""

    async def broadcast(self, message: dict[str, Any]) -> None: ...

    async def stop(self) -> None: ...


class TelemetryBridge:
    """
    Thin, stateless-except-for-the-shared-snapshot translation layer.

    Wired into EventBroker exactly like CrawlLogSink / DebugLogSink
    — one subscribe() call per event type, one put() method. No queue sits
    between the broker and this class.
    """

    def __init__(
        self,
        snapshot: CrawlStateSnapshot,
        gateway: Broadcaster,
        priority_strategy_name: str = "balanced",
    ) -> None:
        self.snapshot = snapshot
        self.gateway = gateway
        self.priority_strategy_name = priority_strategy_name
        self._dispatch: Dict[type, Callable[[Any], Any]] = {}

        # stage start-time correlation, so PIPELINE_EVENT can report a real
        # duration_ms even though most *StartedEvent / *CompletedEvent pairs
        # don't carry timing themselves. Keyed by (stage, node_id).
        self._stage_started_at: Dict[tuple[str, Optional[str]], float] = {}

        # url -> partial NODE_SCORED_DETAIL fields, populated when priority
        # is calculated (the last point a Link object with both its NLP
        # breakdown and LLM score is available) and consumed the moment the
        # resulting node actually appears (NodeAddedEvent). See the two
        # handlers for the full explanation of why this indirection exists.
        self.pending_detail: Dict[str, dict[str, Any]] = {}

        self._status_observer: StatusObserver | None = None

    # ------------------------------------------------------------------
    # Lifecycle — called once by crawler.start()
    # ------------------------------------------------------------------

    def register_handlers(self) -> None:
        """
        Bind event types to handler methods.

        Builds the dispatch table. The crawler calls it once at start, before
        it reads event_types to subscribe the bridge to the broker.
        """
        self._dispatch = {
            event_type: partial(translator, self)
            for table in (
                NODE_TRANSLATORS,
                REQUEST_TRANSLATORS,
                EXTRACTION_TRANSLATORS,
                FILTERING_TRANSLATORS,
                SCORING_TRANSLATORS,
                PRIORITY_TRANSLATORS,
                TRANSFORMATION_TRANSLATORS,
                EXPORT_TRANSLATORS,
                FAILURE_TRANSLATORS,
            )
            for event_type, translator in table.items()
        }

    def watch_status(self, board: StatusBoard) -> None:
        """Send SUBSYSTEM_STATUS to the UI whenever an entry on ``board`` changes.

        Call it on the event loop the gateway runs on, once the gateway exists. Changes are
        coalesced per subsystem by ``StatusObserver``. ``put`` stops the watch when the
        crawl's stop event arrives.
        """
        self._status_observer = StatusObserver(board, self._send_status)
        self._status_observer.start()

    async def _send_status(self, entry: SubsystemStatus) -> None:
        """Broadcast ``{"type": "SUBSYSTEM_STATUS", "ts": ..., "entry": {...}}``."""
        message = SubsystemStatusMessage(ts=time.time(), entry=entry).model_dump(mode="json")
        await self.gateway.broadcast(message)

    async def send_settings_changed(self, changes: list[SettingChange]) -> None:
        """Broadcast ``{"type": "SETTINGS_CHANGED", "ts": ..., "changes": [...]}``."""
        message = SettingsChangedMessage(ts=time.time(), changes=changes)
        await self.gateway.broadcast(message.model_dump(mode="json"))

    @property
    def event_types(self) -> tuple[type, ...]:
        """The events this bridge translates, which are the events the crawl
        subscribes it to. Valid once `register_handlers` has run."""
        if not self._dispatch:
            raise RuntimeError("TelemetryBridge.register_handlers() must run before event_types")
        return tuple(self._dispatch)

    # ------------------------------------------------------------------
    # EventBroker entry point
    # ------------------------------------------------------------------

    async def put(self, event: Any) -> None:
        """
        Called by EventBroker for each subscribed event.

        No queue. Translate synchronously, broadcast asynchronously. A
        handler may return one message dict, a list of them, or None.
        """
        handler = self._dispatch.get(type(event))
        if handler is None:
            return

        try:
            result = handler(event)
            if result is None:
                return
            messages = result if isinstance(result, list) else [result]
            for message in messages:
                if message is not None:
                    await self.gateway.broadcast(message)
        except Exception:
            log.exception("Translation failed for event %s", type(event).__name__)

        if type(event).__name__ == "StopCrawlEvent":
            # The final CRAWL_STOPPED has been sent, so Crawler.start() can finish.
            await self.close()

    async def close(self) -> None:
        """Send the last status changes the observer still holds, then close the server, so
        gateway.start() returns."""
        if self._status_observer is not None:
            await self._status_observer.stop()
        await self.gateway.stop()

    # ==================================================================
    # Helpers the translators call (translation_context.TranslationContext)
    # ==================================================================

    def tick(
        self,
        *,
        stage: str,
        phase: str,
        node_id: Optional[str] = None,
        worker_id: Optional[int] = None,
        queue_size: Optional[int] = None,
        detail: Optional[str] = None,
    ) -> dict[str, Any]:
        """Record one pipeline lifecycle tick and build its PIPELINE_EVENT
        message. Shared by every stage translator so the
        started->completed/failed duration correlation lives in one place.
        """
        duration_ms = None
        key = (stage, node_id)

        if phase == "started" and node_id is not None:
            self._stage_started_at[key] = time.monotonic()
        elif phase in ("completed", "failed") and node_id is not None:
            start = self._stage_started_at.pop(key, None)
            if start is not None:
                duration_ms = round((time.monotonic() - start) * 1000, 2)

        self.snapshot.record_pipeline_event(
            stage=stage,
            phase=phase,
            queue_size=queue_size,
            duration_ms=duration_ms,
        )

        return {
            "type": "PIPELINE_EVENT",
            "ts": time.time(),
            "stage": stage,
            "phase": phase,
            "node_id": node_id,
            "worker_id": worker_id,
            "queue_size": queue_size,
            "duration_ms": duration_ms,
            "detail": detail,
        }

    def record_error(
        self, *, node_id: Optional[str], stage: str, error_type: str, error_message: str
    ) -> dict[str, Any]:
        self.snapshot.add_error(
            node_id=node_id,
            stage=stage,
            error_type=error_type,
            error_message=error_message,
        )
        return {
            "type": "NODE_ERROR",
            "ts": time.time(),
            "node_id": node_id,
            "stage": stage,
            "error_type": error_type,
            "error_message": error_message,
        }
