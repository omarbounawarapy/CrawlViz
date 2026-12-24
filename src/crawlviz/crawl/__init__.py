"""Running a crawl: the crawl controller, the composition root, the stage registry, the
event broker, live settings, the stop controller, blueprint bootstrapping and the run
preflight.

Other areas import from `crawlviz.crawl`, never from a module inside it (ARCH-2).
"""

from .boot_strapper import BootStrapper
from .crawl_controller import (
    CrawlAlreadyRunningError,
    CrawlController,
    CrawlNotRunningError,
    CrawlOutcome,
    CrawlStatus,
    RunnableCrawl,
    StopResult,
    crawl_identity,
    failed_outcome,
)
from .crawler import Crawler, new_crawl_id, template_file_of
from .event_broker import EventBroker
from .event_registry import EventRegistry
from .live_settings import LIVE_BINDINGS, LiveSettingsError, apply_live, live_fields
from .preflight import ModelChoice, find_preflight_problems
from .run_mode import (
    ASK_MODEL,
    RECORDED_ONLY,
    LlmAnswers,
    RunMode,
    RunModeInfo,
    resolve_run_mode,
)
from .stages import (
    STAGES,
    StageInputs,
    StageSpec,
    build_page_fetcher,
    build_stages,
    priority_strategy_name,
    resolved_stop_conditions,
)
from .stop_controller import IDLE_CONFIRMATION_CHECKS, StopConditions, StopController
from .ui_layer import crawl_stream_url

__all__ = [
    "ASK_MODEL",
    "IDLE_CONFIRMATION_CHECKS",
    "LIVE_BINDINGS",
    "RECORDED_ONLY",
    "STAGES",
    "BootStrapper",
    "CrawlAlreadyRunningError",
    "CrawlController",
    "CrawlNotRunningError",
    "CrawlOutcome",
    "CrawlStatus",
    "Crawler",
    "EventBroker",
    "EventRegistry",
    "LiveSettingsError",
    "LlmAnswers",
    "ModelChoice",
    "RunMode",
    "RunModeInfo",
    "RunnableCrawl",
    "StageInputs",
    "StageSpec",
    "StopConditions",
    "StopController",
    "StopResult",
    "apply_live",
    "build_page_fetcher",
    "build_stages",
    "crawl_identity",
    "crawl_stream_url",
    "failed_outcome",
    "find_preflight_problems",
    "live_fields",
    "new_crawl_id",
    "priority_strategy_name",
    "resolve_run_mode",
    "resolved_stop_conditions",
    "template_file_of",
]
