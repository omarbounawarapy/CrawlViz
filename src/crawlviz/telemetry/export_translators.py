"""PIPELINE_EVENT ticks and NODE_ERROR messages for export batches and rows."""

import time
from collections.abc import Callable
from typing import Any

from crawlviz.events import (
    ExportBatchCompletedEvent,
    ExportBatchFailedEvent,
    ExportBatchStartedEvent,
    ExportRowFailedEvent,
)
from crawlviz.telemetry.translation_context import Message, TranslationContext


def on_export_started(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="export", phase="started", detail=f"{event.table} (batch={event.batch_size})"
    )


def on_export_completed(bridge: TranslationContext, event: Any) -> Message:
    # This is the one V1 event that already carried its own duration --
    # honor it instead of the started/completed correlation, since export
    # batches aren't tracked per-node the way every other stage is.
    bridge.snapshot.record_pipeline_event(
        stage="export", phase="completed", duration_ms=event.duration_ms
    )
    return {
        "type": "PIPELINE_EVENT",
        "ts": time.time(),
        "stage": "export",
        "phase": "completed",
        "node_id": None,
        "worker_id": None,
        "queue_size": None,
        "duration_ms": event.duration_ms,
        "detail": f"{event.table}: {event.inserted_count} rows",
    }


def on_export_failed(bridge: TranslationContext, event: Any) -> list[Message]:
    return [
        bridge.tick(stage="export", phase="failed", detail=f"{event.table}: {event.error_message}"),
        bridge.record_error(
            node_id=None,
            stage="export",
            error_type=event.error_type,
            error_message=event.error_message,
        ),
    ]


def on_export_row_failed(bridge: TranslationContext, event: Any) -> Message:
    return bridge.record_error(
        node_id=None,
        stage="export",
        error_type=event.error_type,
        error_message=f"{event.table}.{event.field}: {event.value!r}",
    )


EXPORT_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    ExportBatchStartedEvent: on_export_started,
    ExportBatchCompletedEvent: on_export_completed,
    ExportBatchFailedEvent: on_export_failed,
    ExportRowFailedEvent: on_export_row_failed,
}
