from dataclasses import dataclass
from typing import Literal

StopReason = Literal[
    "MAX_NODES_REACHED",
    "MAX_DEPTH_REACHED",
    "TARGET_REACHED",
    "TIME_LIMIT_REACHED",
    "NO_PROGRESS",
    "FRONTIER_EXHAUSTED",
    "MANUAL_STOP",
]


@dataclass
class StopCrawlEvent:
    reason: StopReason
    node_count: int
    max_depth: int
    duration: float
    detail: str | None = None
    seq: int = 0  # assigned by EventBroker.emit
