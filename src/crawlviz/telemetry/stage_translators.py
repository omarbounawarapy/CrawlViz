"""PIPELINE_EVENT ticks and NODE_ERROR messages for the request, extraction, filtering,
priority and transformation stages, and for crawl-wide failures.
"""

from collections.abc import Callable
from typing import Any

from crawlviz.events import (
    ExtractionStartedEvent,
    FilteringEnqueuedEvent,
    FilteringPipelineErrorEvent,
    FilteringWorkerCycleStartedEvent,
    ItemExtractionCompletedEvent,
    LinkExtractionCompletedEvent,
    PriorityCalculationFailedEvent,
    PriorityCalculationStartedEvent,
    ProcessingExtractionFailedEvent,
    RequestEnqueuedEvent,
    RequestFailedEvent,
    RequestResponseReceivedEvent,
    RequestStartedEvent,
    RetryOperationFailedEvent,
    StorageOperationFailedEvent,
    TransformationCompletedEvent,
    TransformationFailedEvent,
    TransformationStartedEvent,
)
from crawlviz.telemetry.translation_context import Message, TranslationContext


def on_request_enqueued(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="request", phase="enqueued", node_id=event.node_id, queue_size=event.queue_size
    )


def on_request_started(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="request",
        phase="started",
        node_id=event.node_id,
        worker_id=event.worker_id,
        detail=event.url,
    )


def on_request_completed(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="request",
        phase="completed",
        node_id=event.node_id,
        detail=f"{event.response_size} B",
    )


def on_request_failed(bridge: TranslationContext, event: Any) -> list[Message]:
    node_id = str(event.node.get_id())
    return [
        bridge.tick(stage="request", phase="failed", node_id=node_id, detail=event.error_message),
        bridge.record_error(
            node_id=node_id,
            stage="request",
            error_type=event.error_type,
            error_message=event.error_message,
        ),
    ]


def on_extraction_started(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="extraction", phase="started", node_id=event.node_id, worker_id=event.worker_id
    )


def on_extraction_links_done(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="extraction",
        phase="completed",
        node_id=event.node_id,
        detail=f"{event.extracted_links_count} links",
    )


def on_extraction_items_done(bridge: TranslationContext, event: Any) -> None:
    # Second half of the same extraction call (on_extraction_links_done
    # already closed out the started->completed pair for this node);
    # folded into the metrics via the links-done tick rather than
    # double-counting a second "completed" for one extraction pass.
    return None


def on_extraction_failed(bridge: TranslationContext, event: Any) -> list[Message]:
    node_id = str(event.node.get_id())
    return [
        bridge.tick(
            stage="extraction", phase="failed", node_id=node_id, detail=event.error_message
        ),
        bridge.record_error(
            node_id=node_id,
            stage="extraction",
            error_type=event.error_type,
            error_message=event.error_message,
        ),
    ]


def on_filtering_enqueued(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="filtering", phase="enqueued", node_id=event.node_id, queue_size=event.queue_size
    )


def on_filtering_started(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="filtering", phase="started", node_id=event.node_id, worker_id=event.worker_id
    )


def on_filtering_failed(bridge: TranslationContext, event: Any) -> list[Message]:
    node_id = str(event.node.get_id())
    return [
        bridge.tick(stage="filtering", phase="failed", node_id=node_id, detail=event.error_message),
        bridge.record_error(
            node_id=node_id,
            stage="filtering",
            error_type=event.error_type,
            error_message=event.error_message,
        ),
    ]


def on_priority_started(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="priority", phase="started", node_id=event.node_id, worker_id=event.worker_id
    )


def on_priority_failed(bridge: TranslationContext, event: Any) -> list[Message]:
    node_id = str(event.node.get_id())
    return [
        bridge.tick(stage="priority", phase="failed", node_id=node_id, detail=event.error_message),
        bridge.record_error(
            node_id=node_id,
            stage="priority",
            error_type=event.error_type,
            error_message=event.error_message,
        ),
    ]


def on_transformation_started(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="transformation",
        phase="started",
        node_id=event.node_id,
        worker_id=event.worker_id,
    )


def on_transformation_completed(bridge: TranslationContext, event: Any) -> Message:
    node_id = str(event.node.get_id())
    return bridge.tick(
        stage="transformation",
        phase="completed",
        node_id=node_id,
        detail=f"{event.output_count} items",
    )


def on_transformation_failed(bridge: TranslationContext, event: Any) -> list[Message]:
    node_id = str(event.node.get_id())
    return [
        bridge.tick(
            stage="transformation", phase="failed", node_id=node_id, detail=event.error_message
        ),
        bridge.record_error(
            node_id=node_id,
            stage="transformation",
            error_type=event.error_type,
            error_message=event.error_message,
        ),
    ]


def on_storage_failed(bridge: TranslationContext, event: Any) -> Message:
    return bridge.record_error(
        node_id=event.correlation_id,
        stage="storage",
        error_type=event.error_type,
        error_message=event.error_message,
    )


def on_retry_failed(bridge: TranslationContext, event: Any) -> Message:
    return bridge.record_error(
        node_id=event.correlation_id,
        stage=f"retry:{event.stage}",
        error_type=event.error_type,
        error_message=event.error_message,
    )


REQUEST_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    RequestEnqueuedEvent: on_request_enqueued,
    RequestStartedEvent: on_request_started,
    RequestResponseReceivedEvent: on_request_completed,
    RequestFailedEvent: on_request_failed,
}


EXTRACTION_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    ExtractionStartedEvent: on_extraction_started,
    LinkExtractionCompletedEvent: on_extraction_links_done,
    ItemExtractionCompletedEvent: on_extraction_items_done,
    ProcessingExtractionFailedEvent: on_extraction_failed,
}


FILTERING_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    FilteringEnqueuedEvent: on_filtering_enqueued,
    FilteringWorkerCycleStartedEvent: on_filtering_started,
    FilteringPipelineErrorEvent: on_filtering_failed,
}


PRIORITY_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    PriorityCalculationStartedEvent: on_priority_started,
    PriorityCalculationFailedEvent: on_priority_failed,
}


TRANSFORMATION_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    TransformationStartedEvent: on_transformation_started,
    TransformationCompletedEvent: on_transformation_completed,
    TransformationFailedEvent: on_transformation_failed,
}


FAILURE_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    StorageOperationFailedEvent: on_storage_failed,
    RetryOperationFailedEvent: on_retry_failed,
}
