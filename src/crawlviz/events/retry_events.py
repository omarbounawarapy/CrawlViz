from dataclasses import dataclass
from typing import Any


@dataclass
class ScoreRescheduledEvent:
    correlation_id: str
    node: Any


@dataclass
class RetryOperationFailedEvent:
    correlation_id: str | None
    stage: str
    error_type: str
    error_message: str
