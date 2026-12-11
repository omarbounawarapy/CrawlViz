"""The `telemetry` settings: the section models and the defaults this domain owns.

`crawlviz.config` composes them into `RuntimeConfig` (ADR 7).
"""

from crawlviz.shared import ConfigSection, settings_field

# Whether a crawl writes its per-crawl debug trace file unless the settings say otherwise.
DEBUG_TRACE_ENABLED = True
# The port the live graph's WebSocket listens on.
DEFAULT_UI_PORT = 8765
# Bounds on the snapshot's growing collections. Generous relative to the default
# blueprint's max_nodes (500): a few thousand candidate evaluations or errors is a
# realistic ceiling for one run; this only stops a very long crawl growing the snapshot
# without limit.
SNAPSHOT_MAX_CANDIDATES = 4000
SNAPSHOT_MAX_ERRORS = 1000


class ObservabilityConfig(ConfigSection):
    debug_enabled: bool = settings_field(
        DEBUG_TRACE_ENABLED,
        "Write the per-crawl debug trace file.",
        "Observability",
        "toggle",
        effect="On writes a detailed trace file for each crawl, which takes disk space.",
    )
    ui_port: int = settings_field(
        DEFAULT_UI_PORT,
        "Websocket port the live graph connects to.",
        "Observability",
        unit="",
        ge=1,
        le=65535,
        effect="Changing it means the live graph page has to connect to the new port.",
    )
    snapshot_max_candidates: int = settings_field(
        SNAPSHOT_MAX_CANDIDATES,
        "Scoring decisions kept for the live view.",
        "Observability",
        advanced=True,
        ge=1,
        effect="Caps how many scoring decisions the live view can show; older ones are dropped.",
    )
    snapshot_max_errors: int = settings_field(
        SNAPSHOT_MAX_ERRORS,
        "Crawl errors kept for the live view.",
        "Observability",
        advanced=True,
        ge=1,
        effect="Caps how many crawl errors the live view keeps; older ones are dropped.",
    )
