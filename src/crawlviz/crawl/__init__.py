"""Running a crawl: the composition root, the stage registry, the event broker, live
settings, the stop controller, blueprint bootstrapping and the run preflight.

Other areas import from `crawlviz.crawl`, never from a module inside it (ARCH-2).
"""

from .boot_strapper import BootStrapper
from .crawler import Crawler
from .event_broker import EventBroker
from .event_registry import EventRegistry
from .live_settings import LIVE_BINDINGS, LiveSettingsError, apply_live, live_fields
from .preflight import find_preflight_problems
from .stages import STAGES, StageInputs, StageSpec, build_stages, priority_strategy_name
from .stop_controller import IDLE_CONFIRMATION_CHECKS, StopConditions, StopController

__all__ = [
    "IDLE_CONFIRMATION_CHECKS",
    "LIVE_BINDINGS",
    "STAGES",
    "BootStrapper",
    "Crawler",
    "EventBroker",
    "EventRegistry",
    "LiveSettingsError",
    "StageInputs",
    "StageSpec",
    "StopConditions",
    "StopController",
    "apply_live",
    "build_stages",
    "find_preflight_problems",
    "live_fields",
    "priority_strategy_name",
]
