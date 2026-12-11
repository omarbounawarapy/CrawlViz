"""Telemetry: what the crawl tells the UI and the logs.

The telemetry bridge and its snapshot, the UI WebSocket gateway, the status board and what
streams its changes (ADR 8), and the crawl and debug log sinks.
Other areas import from `crawlviz.telemetry`, never from a module inside it (ARCH-2).
"""

from .crawl_log_sink import CrawlLogSink
from .crawl_state_snapshot import CrawlMetrics, CrawlStateSnapshot, NodeRecord
from .debug_log_sink import DebugLogSink
from .settings import (
    DEBUG_TRACE_ENABLED,
    DEFAULT_UI_PORT,
    SNAPSHOT_MAX_CANDIDATES,
    SNAPSHOT_MAX_ERRORS,
    ObservabilityConfig,
)
from .status_board import StatusBoard, StatusListener
from .status_observer import STATUS_COALESCE_MS, StatusObserver, StatusSender
from .telemetry_bridge import TelemetryBridge
from .ui_websocket_gateway import UIWebSocketGateway, allowed_origins_for

__all__ = [
    "DEBUG_TRACE_ENABLED",
    "DEFAULT_UI_PORT",
    "SNAPSHOT_MAX_CANDIDATES",
    "SNAPSHOT_MAX_ERRORS",
    "STATUS_COALESCE_MS",
    "CrawlLogSink",
    "CrawlMetrics",
    "CrawlStateSnapshot",
    "DebugLogSink",
    "NodeRecord",
    "ObservabilityConfig",
    "StatusBoard",
    "StatusListener",
    "StatusObserver",
    "StatusSender",
    "TelemetryBridge",
    "UIWebSocketGateway",
    "allowed_origins_for",
]
