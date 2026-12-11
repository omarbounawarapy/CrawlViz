"""``GET /api/v2/ui-config``: what the UI needs before its first other call (ADR 9).

The package version, the wire protocol, the WebSocket URL the crawl stream is served on,
how crawls run in this process, and the score display scale.
"""

from importlib.metadata import version

from fastapi import APIRouter

from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.crawl_launcher import load_run_settings
from crawlviz.api.schemas import RunModeReply, ScoreScales, UiConfigReply
from crawlviz.config import default_runtime_paths
from crawlviz.contracts import WIRE_PROTOCOL
from crawlviz.crawl import crawl_stream_url, resolve_run_mode
from crawlviz.offline import is_offline
from crawlviz.scoring import SCORE_DISPLAY_FACTORS

DISTRIBUTION_NAME = "crawlviz"

router = APIRouter(prefix=API_V2_PREFIX, tags=["ui-config"])


@router.get("/ui-config", response_model=UiConfigReply, operation_id="fetchUiConfig")
def fetch_ui_config() -> UiConfigReply:
    """The values the UI starts from. The stream URL follows the saved live-graph port."""
    config = load_run_settings(default_runtime_paths(), None)
    run_mode = resolve_run_mode(offline=is_offline())
    return UiConfigReply(
        app_version=version(DISTRIBUTION_NAME),
        protocol=WIRE_PROTOCOL,
        crawl_stream_url=crawl_stream_url(config.observability.ui_port),
        mode=RunModeReply(
            mode=run_mode.mode,
            provider=run_mode.provider,
            model=run_mode.model,
            calls_network=run_mode.calls_network,
        ),
        score_scales=ScoreScales(**SCORE_DISPLAY_FACTORS),
    )
