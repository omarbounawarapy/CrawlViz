"""Requests and replies of the ``/api/v2`` crawl routes: status, start and stop.

The status reply carries what the crawl controller knows today: the crawl's state, id,
status board, page counts, LLM call budget and queues, and how the last crawl ended.
Tokens, cache hits and the estimated cost are facts of the board's ``llm`` entry.
"""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, NonNegativeInt, model_validator

from crawlviz.api.schemas.status import CrawlFailure, LlmCallsSnapshot, QueueDepth
from crawlviz.contracts import CrawlEndState, CrawlState, SettingChange, StatusBoardSnapshot
from crawlviz.crawl import ASK_MODEL, LlmAnswers, RunMode


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CrawlOutcomeReply(_Model):
    """How the last crawl ended; `failure` says why when it failed, never the exception text."""

    state: CrawlEndState
    failure: CrawlFailure | None = None


class PageCounts(_Model):
    """Pages the crawl has found, and how many of them it has fetched."""

    found: NonNegativeInt
    fetched: NonNegativeInt


class StatusReply(_Model):
    """Where the crawl is. Before any crawl, `state` is ``idle`` and the rest is null.
    `run_mode`, `board` and `pages` keep the last crawl's values until the next one starts.
    `stream_url` is the WebSocket address of the running crawl's live feed."""

    state: CrawlState
    crawl_id: str | None
    run_mode: RunMode | None
    board: StatusBoardSnapshot | None
    pages: PageCounts | None
    llm_calls: LlmCallsSnapshot | None
    queues: dict[str, QueueDepth] | None
    stream_url: str | None
    outcome: CrawlOutcomeReply | None


class StartCrawlRequest(_Model):
    """The blueprint file to crawl, settings for this run only, and the random seed."""

    blueprint_file: str
    # Any: a partial settings object as JSON, deep-merged over the saved settings.
    overrides: dict[str, Any] | None = None
    seed: int | None = None


class StartCheckRequest(_Model):
    """The crawl to check: a blueprint file, or a recorded run to repeat and where its LLM
    answers come from (see ``RerunRequest``)."""

    blueprint_file: str | None = None
    run_id: str | None = None
    overrides: dict[str, Any] | None = None  # Any: see StartCrawlRequest
    llm_answers: LlmAnswers = ASK_MODEL

    @model_validator(mode="after")
    def _names_one_crawl(self) -> "StartCheckRequest":
        if (self.blueprint_file is None) == (self.run_id is None):
            raise ValueError("Give a blueprint_file or a run_id, not both")
        if self.run_id is None and self.llm_answers != ASK_MODEL:
            raise ValueError("Only a recorded run has answers to reuse")
        return self


class CrawlLimitReply(_Model):
    """A limit of the crawl, and the default, which is safe for a small site."""

    name: Literal["max_nodes", "max_depth", "max_duration"]
    value: float
    safe_value: float


class StartCheckReply(_Model):
    """What to know before starting. ``problems`` are the reasons a start would be refused
    now, each in plain words; a limit above its safe value is only a warning."""

    limits: list[CrawlLimitReply]
    llm_call_limit: int | None
    llm_token_limit: int | None
    llm_cost_limit_usd: float | None
    problems: list[str]


class RerunRequest(_Model):
    """Without ``overrides`` the crawl has the recorded settings; with them, the saved settings
    and these. ``GET .../inputs`` gives the overrides that amount to the recorded settings.

    ``llm_answers`` says where the scores come from: ``ask_model`` calls the model again,
    ``recorded`` uses the run's recorded answers and makes no call (links without one keep
    their NLP score), ``recorded_then_model`` asks the model only for the missing ones."""

    overrides: dict[str, Any] | None = None  # Any: see StartCrawlRequest
    llm_answers: LlmAnswers = ASK_MODEL


class RunInputsReply(_Model):
    """What a recorded run was started with."""

    run_id: str
    # Any: a blueprint and a settings patch are JSON with schemas of their own.
    blueprint: dict[str, Any]
    overrides: dict[str, Any]
    seed: int | None
    # How many prompts have a recorded answer that a new crawl can reuse.
    recorded_answers: NonNegativeInt


class LiveSettingsReply(_Model):
    """The settings the running crawl can take now, as nested sections with its values."""

    values: dict[str, Any]  # Any: see StartCrawlRequest


class ChangeSettingsRequest(_Model):
    """Settings to change on the running crawl, as nested sections. With ``persist`` they
    are saved for later crawls too."""

    values: dict[str, Any]  # Any: see StartCrawlRequest
    persist: bool = False


class ChangeSettingsReply(_Model):
    """What changed; empty when the crawl already had these values."""

    changes: list[SettingChange]
    persisted: bool


class StartCrawlReply(_Model):
    crawl_id: str


class StopCrawlReply(_Model):
    """The stop has begun; GET /api/v2/status reports ``stopping``, then ``stopped``."""

    crawl_id: str
