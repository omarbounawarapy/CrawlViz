"""Builds the crawl's UI bridge: the WebSocket gateway, the event recorder and the
telemetry bridge that turns crawl events into UI messages."""

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from crawlviz.config import CORS_ORIGIN_REGEX, CORS_ORIGINS
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.contracts import dump_run_manifest
from crawlviz.crawl.event_broker import EventBroker
from crawlviz.runs import EventRecorder, RecordingGateway, redact_manifest
from crawlviz.telemetry import (
    CrawlStateSnapshot,
    TelemetryBridge,
    UIWebSocketGateway,
    allowed_origins_for,
)

# The host the live-graph WebSocket gateway binds; the UI connects to `crawl_stream_url`.
GATEWAY_HOST = "localhost"


def crawl_stream_url(port: int) -> str:
    """The WebSocket URL the UI opens to follow a crawl whose gateway listens on `port`."""
    return f"ws://{GATEWAY_HOST}:{port}"


logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RunRecord:
    """What the event recorder writes about the run, and where."""

    run_dir: Path
    # Recorded as JSON, after secrets are redacted.
    manifest: dict[str, Any]


@dataclass(frozen=True)
class UiLayer:
    """The built UI bridge: the gateway to start and stop, and the telemetry that feeds it."""

    gateway: RecordingGateway
    telemetry: TelemetryBridge


def build_ui_layer(
    *,
    config: RuntimeConfig,
    ui_port: int,
    event_broker: EventBroker,
    priority_strategy: str,
    record: RunRecord,
) -> UiLayer:
    """Build the UI bridge: the WebSocket gateway, the event recorder
    and the TelemetryBridge, subscribed to every event it translates."""
    obs = config.observability
    snapshot = CrawlStateSnapshot(
        max_candidates=obs.snapshot_max_candidates, max_errors=obs.snapshot_max_errors
    )
    ui_gateway = UIWebSocketGateway(
        snapshot,
        host=GATEWAY_HOST,
        port=ui_port,
        allowed_origins=allowed_origins_for(CORS_ORIGINS, CORS_ORIGIN_REGEX),
    )
    recorder = EventRecorder(record.run_dir)
    try:
        recorder.record(snapshot.to_full_snapshot())
        recorder.write_manifest(dump_run_manifest(redact_manifest(record.manifest)))
        recording_gateway = RecordingGateway(ui_gateway, recorder)
        telemetry = TelemetryBridge(
            snapshot, recording_gateway, priority_strategy_name=priority_strategy
        )
        telemetry.register_handlers()
        event_broker.subscribe(telemetry, telemetry.event_types)
    except BaseException:
        # Nothing owns the open event log yet, so nothing else would close it.
        _close_after_failure(recorder)
        raise
    # Stopping the gateway closes the event log as well as the server.
    return UiLayer(gateway=recording_gateway, telemetry=telemetry)


def _close_after_failure(recorder: EventRecorder) -> None:
    """Close the event log without letting a failure to close hide the error that
    is being handled: that one is re-raised by the caller, this one is logged."""
    try:
        recorder.close()
    except Exception:
        logger.exception(
            "Could not close the event log %s after the UI layer failed to build",
            recorder.events_path,
        )
