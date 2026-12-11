"""Requests and replies of the ``/api/v2`` crawl routes: status, start and stop.

The status reply carries what the crawl controller knows today: the crawl's state, id,
status board, LLM call budget and queues, and how the last crawl ended. The run mode,
page counts, tokens and cost that ADR 12 lists join it as their sources are wired.
"""

from typing import Any

from pydantic import BaseModel, ConfigDict

from crawlviz.api.schemas.status import CrawlFailure, LlmCallsSnapshot, QueueDepth
from crawlviz.contracts import CrawlEndState, CrawlState, StatusBoardSnapshot


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CrawlOutcomeReply(_Model):
    """How the last crawl ended; `failure` says why when it failed, never the exception text."""

    state: CrawlEndState
    failure: CrawlFailure | None = None


class StatusReply(_Model):
    """Where the crawl is. Before any crawl, `state` is ``idle`` and the rest is null."""

    state: CrawlState
    crawl_id: str | None
    board: StatusBoardSnapshot | None
    llm_calls: LlmCallsSnapshot | None
    queues: dict[str, QueueDepth] | None
    outcome: CrawlOutcomeReply | None


class StartCrawlRequest(_Model):
    """The blueprint file to crawl, settings for this run only, and the random seed."""

    blueprint_file: str
    # Any: a partial settings object as JSON, deep-merged over the saved settings.
    overrides: dict[str, Any] | None = None
    seed: int | None = None


class StartCrawlReply(_Model):
    crawl_id: str


class StopCrawlReply(_Model):
    """The stop has begun; GET /api/v2/status reports ``stopping``, then ``stopped``."""

    crawl_id: str
