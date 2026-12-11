"""Telemetry: what the crawl tells the UI and the logs.

The telemetry bridge and its snapshot, the UI WebSocket gateway, the status board and what
streams its changes (ADR 8), and the crawl and debug log sinks.
Other areas import from `crawlviz.telemetry`, never from a module inside it (ARCH-2).
"""

from .crawl_log_sink import CrawlLogSink
from .crawl_state_snapshot import CrawlMetrics, CrawlStateSnapshot, NodeRecord
from .debug_log_sink import DebugLogSink
from .status_board import StatusBoard, StatusListener
from .status_observer import STATUS_COALESCE_MS, StatusObserver, StatusSender
from .telemetry_bridge import TelemetryBridge
from .ui_websocket_gateway import UIWebSocketGateway, allowed_origins_for

__all__ = [
    "STATUS_COALESCE_MS",
    "CrawlLogSink",
    "CrawlMetrics",
    "CrawlStateSnapshot",
    "DebugLogSink",
    "NodeRecord",
    "StatusBoard",
    "StatusListener",
    "StatusObserver",
    "StatusSender",
    "TelemetryBridge",
    "UIWebSocketGateway",
    "allowed_origins_for",
]
