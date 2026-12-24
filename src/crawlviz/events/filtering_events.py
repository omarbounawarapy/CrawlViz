from dataclasses import dataclass
from typing import Any, Literal

from crawlviz.shared import Link

# =========================================================
# 1. ENQUEUE / BACKPRESSURE
# =========================================================


@dataclass
class FilteringEnqueuedEvent:
    correlation_id: str
    node_id: str
    queue_size: int


# =========================================================
# 2. WORKER LIFECYCLE
# =========================================================


@dataclass
class FilteringWorkerCycleStartedEvent:
    correlation_id: str
    worker_id: int
    node_id: str


# =========================================================
# 3. INPUT OBSERVABILITY
# =========================================================


@dataclass
class FilteringInputSnapshotEvent:
    correlation_id: str
    raw_links_count: int
    raw_items_count: int


# =========================================================
# 4. LINK FILTERING TRACE
# =========================================================


@dataclass
class LinkFilteringCompletedEvent:
    correlation_id: str
    accepted: list[str]
    rejected_count: int


# =========================================================
# 5. ITEM FILTERING TRACE
# =========================================================


@dataclass
class ItemFilteringCompletedEvent:
    correlation_id: str
    accepted: list[Any]  # (item, hash)
    rejected_count: int


# =========================================================
# 6. SUCCESS OUTPUT (DOWNSTREAM INPUT)
# =========================================================


@dataclass
class ContentFilteredEvent:
    correlation_id: str
    node: Any
    links: list[Link]
    items: list[Any]
    accepted_links_count: int
    rejected_links_count: int
    accepted_items_count: int
    rejected_items_count: int


# =========================================================
# 7. FAILURE (STRICT DEBUG CONTEXT)
# =========================================================


@dataclass
class FilteringPipelineErrorEvent:
    correlation_id: str | None
    node: Any
    stage: Literal["WORKER_EXECUTION"]
    error_type: str
    error_message: str
