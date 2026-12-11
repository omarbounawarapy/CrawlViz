"""The run mode: whether a crawl runs on offline doubles or calls a live LLM provider.

`resolve_run_mode` is the one place that turns the offline switch and a blueprint's scoring
settings into a `RunModeInfo`. The crawl start reads it to choose the LLM and the fetcher,
and the API reports it, so the page and the crawl never disagree (ADR 9).

The offline switch is the ``CRAWLVIZ_OFFLINE`` environment variable, read by
``crawlviz.offline.is_offline``; it is a safety switch for tests, not a user setting. A
cached mode, which replays recorded LLM answers, arrives with the replay cache.
"""

from dataclasses import dataclass
from typing import Literal

RunMode = Literal["offline", "live"]


@dataclass(frozen=True)
class RunModeInfo:
    """How a crawl runs. `provider` and `model` are what a live crawl calls, and None when
    no blueprint was given or the crawl is offline. `calls_network` is true when the crawl
    fetches real pages and calls a provider."""

    mode: RunMode
    provider: str | None
    model: str | None
    calls_network: bool


def resolve_run_mode(
    *, offline: bool, provider: str | None = None, model: str | None = None
) -> RunModeInfo:
    """The run mode for the offline switch and, when a blueprint is chosen, its scoring
    provider (``scoring.params.scoring_type``) and model (``model_information``)."""
    if offline:
        return RunModeInfo(mode="offline", provider=None, model=None, calls_network=False)
    return RunModeInfo(mode="live", provider=provider, model=model, calls_network=True)
