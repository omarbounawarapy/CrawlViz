"""Debug log lines for the stage events, one function each.

Each function returns the ``[TAG] STATUS field=value ...`` body of a line; `DebugLogSink`
adds the time and worker prefix. `DEBUG_LINE_FORMATTERS` is the one list of the event types
the debug log records: the stage events, then the trace events.
"""

from collections.abc import Callable
from typing import Any

from crawlviz.events import (
    EmptyScoreResultsEvent,
    # Expansion trace events
    ExportBatchFailedEvent,
    ExportBatchStartedEvent,
    ExportRowFailedEvent,
    # Extraction
    ExtractionStartedEvent,
    # Filtering
    FilteringInputSnapshotEvent,
    FilteringPipelineErrorEvent,
    ItemExtractionCompletedEvent,
    ItemFilteringCompletedEvent,
    LinkExtractionCompletedEvent,
    LinkFilteringCompletedEvent,
    # NLP trace events
    NodeContentSetEvent,
    NoLinksToScoreEvent,
    PriorityCalculatedEvent,
    PriorityCalculationFailedEvent,
    # Priority
    PriorityCalculationStartedEvent,
    ProcessingExtractionFailedEvent,
    RequestFailedEvent,
    RequestResponseReceivedEvent,
    # Requests
    RequestStartedEvent,
    # Retry
    RetryOperationFailedEvent,
    ScoringCompletedEvent,
    ScoringFailedEvent,
    # Scoring
    ScoringStartedEvent,
    TransformationCompletedEvent,
    TransformationFailedEvent,
    # Transformation
    TransformationStartedEvent,
)
from crawlviz.telemetry.debug_line_text import clean, truncate
from crawlviz.telemetry.debug_trace_formatters import TRACE_LINE_FORMATTERS


def _request_started(e: Any) -> str:
    return f"[REQ] START {clean(e.url)}"


def _response_received(e: Any) -> str:
    return f"[REQ] RESPONSE size={e.response_size}"


def _request_failed(e: Any) -> str:
    return f"[REQ] FAILED error={e.error_message}"


def _extraction_started(e: Any) -> str:
    return f"[EXTRACT] START node={e.node_id}"


def _links_extracted(e: Any) -> str:
    return f"[EXTRACT] LINKS count={e.extracted_links_count}"


def _items_extracted(e: Any) -> str:
    return f"[EXTRACT] ITEMS count={e.extracted_items_count}"


def _extraction_failed(e: Any) -> str:
    return f"[EXTRACT] FAILED {e.error_message}"


def _filter_input(e: Any) -> str:
    return f"[FILTER] INPUT links={e.raw_links_count} items={e.raw_items_count}"


def _link_filter(e: Any) -> str:
    return f"[FILTER] LINKS kept={len(e.accepted)} rejected={e.rejected_count}"


def _item_filter(e: Any) -> str:
    return f"[FILTER] ITEMS kept={len(e.accepted)} rejected={e.rejected_count}"


def _filter_failed(e: Any) -> str:
    return f"[FILTER] FAILED stage={e.stage} error={e.error_message}"


def _transformation_started(e: Any) -> str:
    return f"[TRANSFORM] START node={e.node_id} items={e.items_count}"


def _transformation_done(e: Any) -> str:
    return f"[TRANSFORM] DONE items={len(e.transformed_items)}"


def _transformation_failed(e: Any) -> str:
    return f"[TRANSFORM] FAILED error={e.error_message}"


def _scoring_started(e: Any) -> str:
    return f"[SCORING] START node={e.node_id}"


def _scoring_done(e: Any) -> str:
    return f"[SCORING] DONE count={e.output_count}"


def _scoring_failed(e: Any) -> str:
    return f"[SCORING] FAILED {e.error_message}"


def _empty_score(e: Any) -> str:
    return f"[SCORING] EMPTY_RESULT node={e.node.get_id()}"


def _no_links_to_score(e: Any) -> str:
    return f"[SCORING] NO_LINKS node={e.node.get_id()}"


def _content_set(e: Any) -> str:
    return f"[STORAGE] CONTENT_SET node={e.correlation_id}"


def _priority_started(e: Any) -> str:
    return f"[PRIORITY] START node={e.node_id}"


def _priority_done(e: Any) -> str:
    return f"[PRIORITY] DONE output={e.output_count}"


def _priority_failed(e: Any) -> str:
    return f"[PRIORITY] FAILED {e.error_message}"


def _export_row_failed(e: Any) -> str:
    return (
        f"[EXPORT] ROW_FAIL "
        f"table={clean(e.table)} "
        f"field={e.field} "
        f"value={truncate(str(e.value))} "
        f"error={e.error_type}"
    )


def _export_failed_event(e: Any) -> str:
    return (
        f"[EXPORT] BATCH_FAIL table={clean(e.table)} error={e.error_type}: {clean(e.error_message)}"
    )


def _export_batch_started(e: Any) -> str:
    return f"[EXPORT] BATCH_START table={clean(e.table)} size={e.batch_size}"


def _retry_failed(e: Any) -> str:
    return (
        f"[RETRY] FAILED "
        f"stage={clean(e.stage)} "
        f"error_type={e.error_type} "
        f"error_message={truncate(e.error_message)}"
    )


DEBUG_LINE_FORMATTERS: dict[type, Callable[[Any], str]] = {
    RequestStartedEvent: _request_started,
    RequestResponseReceivedEvent: _response_received,
    RequestFailedEvent: _request_failed,
    ExtractionStartedEvent: _extraction_started,
    LinkExtractionCompletedEvent: _links_extracted,
    ItemExtractionCompletedEvent: _items_extracted,
    ProcessingExtractionFailedEvent: _extraction_failed,
    FilteringInputSnapshotEvent: _filter_input,
    LinkFilteringCompletedEvent: _link_filter,
    ItemFilteringCompletedEvent: _item_filter,
    FilteringPipelineErrorEvent: _filter_failed,
    TransformationStartedEvent: _transformation_started,
    TransformationCompletedEvent: _transformation_done,
    TransformationFailedEvent: _transformation_failed,
    ScoringStartedEvent: _scoring_started,
    ScoringCompletedEvent: _scoring_done,
    ScoringFailedEvent: _scoring_failed,
    EmptyScoreResultsEvent: _empty_score,
    NoLinksToScoreEvent: _no_links_to_score,
    NodeContentSetEvent: _content_set,
    PriorityCalculationStartedEvent: _priority_started,
    PriorityCalculatedEvent: _priority_done,
    PriorityCalculationFailedEvent: _priority_failed,
    ExportRowFailedEvent: _export_row_failed,
    ExportBatchFailedEvent: _export_failed_event,
    ExportBatchStartedEvent: _export_batch_started,
    RetryOperationFailedEvent: _retry_failed,
    **TRACE_LINE_FORMATTERS,
}
