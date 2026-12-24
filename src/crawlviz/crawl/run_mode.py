"""The run mode: whether a crawl runs on offline doubles, calls a live LLM provider, or
replays the LLM answers of an earlier run.

`resolve_run_mode` is the one place that turns the offline switch and a blueprint's scoring
settings into a `RunModeInfo`. The crawl start reads it to choose the LLM and the fetcher,
and the API reports it, so the page and the crawl never disagree.

The offline switch is the ``CRAWLVIZ_OFFLINE`` environment variable, read by
``crawlviz.offline.is_offline``; it is a safety switch for tests, not a user setting.
"""

from dataclasses import dataclass
from typing import Final, Literal

RunMode = Literal["offline", "live", "cached"]

# Where a repeated run gets its LLM answers: from the model again, from its recording alone, or
# from the recording first and the model for prompts it holds no answer to.
LlmAnswers = Literal["ask_model", "recorded", "recorded_then_model"]
ASK_MODEL: Final = "ask_model"
RECORDED_ONLY: Final = "recorded"


@dataclass(frozen=True)
class RunModeInfo:
    """How a crawl runs. `provider` and `model` are what a live crawl calls, and None when
    no blueprint was given or the crawl is offline. A cached crawl fetches real pages, and asks
    the provider only when the person chose that for prompts without a recorded answer.
    `calls_network` is true when the crawl fetches real pages."""

    mode: RunMode
    provider: str | None
    model: str | None
    calls_network: bool


def resolve_run_mode(
    *,
    offline: bool,
    provider: str | None = None,
    model: str | None = None,
    replays_answers: bool = False,
) -> RunModeInfo:
    """The run mode for the offline switch and, when a blueprint is chosen, its scoring
    provider (``scoring.params.scoring_type``) and model (``model_information``)."""
    if offline:
        return RunModeInfo(mode="offline", provider=None, model=None, calls_network=False)
    mode: RunMode = "cached" if replays_answers else "live"
    return RunModeInfo(mode=mode, provider=provider, model=model, calls_network=True)
