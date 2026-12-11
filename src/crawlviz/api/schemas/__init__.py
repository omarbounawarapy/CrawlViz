"""Request and reply models of the HTTP API (CONTRACT-2). Routers declare them as
``response_model``; the OpenAPI document and the generated UI client are built from them."""

from .crawls import (
    CrawlOutcomeReply,
    StartCrawlReply,
    StartCrawlRequest,
    StatusReply,
    StopCrawlReply,
)
from .errors import ErrorBody, ErrorReply
from .health import HealthReply, ReadinessCheck, ReadyReply
from .status import CrawlFailure, CrawlStatusReply, LlmCallsSnapshot, QueueDepth

__all__ = [
    "CrawlFailure",
    "CrawlOutcomeReply",
    "CrawlStatusReply",
    "ErrorBody",
    "ErrorReply",
    "HealthReply",
    "LlmCallsSnapshot",
    "QueueDepth",
    "ReadinessCheck",
    "ReadyReply",
    "StartCrawlReply",
    "StartCrawlRequest",
    "StatusReply",
    "StopCrawlReply",
]
