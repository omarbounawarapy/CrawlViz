"""Reply of ``GET /api/v2/ui-config``: what the UI reads before any other call (ADR 9).

It carries no secrets: no keys, no session token and no file paths.
"""

from pydantic import BaseModel, ConfigDict

from crawlviz.crawl import RunMode


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RunModeReply(_Model):
    """How crawls run in this backend process. No blueprint is chosen here, so a live mode
    names no provider or model; those come from the blueprint a crawl starts with."""

    mode: RunMode
    provider: str | None
    model: str | None
    calls_network: bool


class ScoreScales(_Model):
    """What takes each score kind to the 0 to 100 display scale."""

    nlp: float
    llm: float
    priority: float


class UiConfigReply(_Model):
    app_version: str
    # The wire protocol; the UI asks for a reload when it was generated for another one.
    protocol: int
    # The only WebSocket URL the UI opens to follow a crawl.
    crawl_stream_url: str
    mode: RunModeReply
    score_scales: ScoreScales
