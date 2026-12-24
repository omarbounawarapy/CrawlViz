"""Request and reply models of the HTTP API (CONTRACT-2). Routers declare them as
``response_model``; the OpenAPI document and the generated UI client are built from them."""

from .blueprints import BlueprintList, BlueprintSummary
from .crawls import (
    ChangeSettingsReply,
    ChangeSettingsRequest,
    CrawlLimitReply,
    CrawlOutcomeReply,
    LiveSettingsReply,
    PageCounts,
    RerunRequest,
    RunInputsReply,
    StartCheckReply,
    StartCheckRequest,
    StartCrawlReply,
    StartCrawlRequest,
    StatusReply,
    StopCrawlReply,
)
from .errors import ErrorBody, ErrorReply
from .health import HealthReply, ReadinessCheck, ReadyReply
from .runs import DeleteRunReply
from .status import CrawlFailure, CrawlStatusReply, LlmCallsSnapshot, QueueDepth
from .ui_config import RunModeReply, ScoreScales, UiConfigReply

__all__ = [
    "BlueprintList",
    "BlueprintSummary",
    "ChangeSettingsReply",
    "ChangeSettingsRequest",
    "CrawlFailure",
    "CrawlLimitReply",
    "CrawlOutcomeReply",
    "CrawlStatusReply",
    "DeleteRunReply",
    "ErrorBody",
    "ErrorReply",
    "HealthReply",
    "LiveSettingsReply",
    "LlmCallsSnapshot",
    "PageCounts",
    "QueueDepth",
    "ReadinessCheck",
    "ReadyReply",
    "RerunRequest",
    "RunInputsReply",
    "RunModeReply",
    "ScoreScales",
    "StartCheckReply",
    "StartCheckRequest",
    "StartCrawlReply",
    "StartCrawlRequest",
    "StatusReply",
    "StopCrawlReply",
    "UiConfigReply",
]
