"""Why a page got its score, put together from what its run recorded.

The event log holds what the cascade decided about the link that led to the page, the
manifest the cascade settings, and `llm_calls.jsonl` what the LLM was asked and answered.
"""

import json
import logging
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any, Literal
from urllib.parse import unquote

from pydantic import BaseModel, ConfigDict, ValidationError

from crawlviz.llm import LLM_CALLS_FILE_NAME, LlmCallRecord, full_candidate_urls
from crawlviz.runs.event_recorder import EVENTS_FILE_NAME

logger = logging.getLogger(__name__)

# What the cascade did with the link that led to the page:
# seed: the crawl started here, nothing was scored
# sent_to_llm: the LLM gave the score
# llm_gave_no_score: the LLM was asked, and its answer held no score for this link
# trusted_without_llm: followed on its NLP score, the LLM was not asked
# not_recorded: the recording does not say
CascadeStep = Literal[
    "seed", "sent_to_llm", "llm_gave_no_score", "trusted_without_llm", "not_recorded"
]


class CascadeSettings(BaseModel):
    """The cut-offs in force when the crawl started. With `percentile_bucketing` they are the
    percentiles of each page's own links, otherwise fixed NLP scores."""

    # The manifest holds every setting of the cascade; only these explain a decision.
    model_config = ConfigDict(extra="ignore")

    percentile_bucketing: bool
    low_threshold: float
    high_threshold: float
    low_percentile: float
    high_percentile: float
    percentile_min_links: int
    high_score_llm_fraction: float
    low_score_sample_fraction: float
    max_llm_links_per_node: int | None = None


class LlmCallView(BaseModel):
    """The call that scored the link. Prompt and reply hold text of web pages: show them as
    text. They are null when the run did not keep them."""

    model_config = ConfigDict(extra="forbid")

    provider: str
    model: str
    started_at: datetime
    latency_ms: float
    attempts: int
    input_tokens: int
    output_tokens: int
    cost_usd: float | None
    cache_hit: bool
    outcome: str
    prompt_hash: str | None
    rendered_prompt: str | None
    raw_reply: str | None


class ScoreExplanation(BaseModel):
    """What decided the score of one page. Scores are raw: NLP and priority 0 to 1, LLM 0 to 100."""

    model_config = ConfigDict(extra="forbid")

    node_id: str
    url: str
    parent_id: str | None
    step: CascadeStep
    nlp_score: float | None = None
    nlp_signals: dict[str, float] = {}
    llm_score: float | None = None
    priority: float | None = None
    priority_strategy: str | None = None
    cascade: CascadeSettings | None = None
    llm_call: LlmCallView | None = None


def explain_score(
    run_dir: Path, node_id: str, manifest: dict[str, Any] | None
) -> ScoreExplanation | None:
    """The explanation for one page of the run, or None when the run has no such page."""
    events_path = run_dir / EVENTS_FILE_NAME
    node: dict[str, Any] | None = None
    detail: dict[str, Any] = {}
    for message in _messages(events_path, ("NODE_ADDED", "NODE_SCORED_DETAIL"), node_id):
        if message["type"] == "NODE_ADDED" and message["node"]["node_id"] == node_id:
            node = message["node"]
        elif message.get("node_id") == node_id:
            detail = message
            break  # sent right after the page was added
    if node is None:
        return None
    parent_id, url = node.get("parent_id"), node["url"]
    call = _scoring_call(run_dir / LLM_CALLS_FILE_NAME, parent_id, url) if parent_id else None
    return ScoreExplanation(
        node_id=node_id,
        url=url,
        parent_id=parent_id,
        step=_cascade_step(events_path, parent_id, url, detail),
        nlp_score=detail.get("nlp_score"),
        nlp_signals=detail.get("nlp_breakdown") or {},
        llm_score=detail.get("llm_score"),
        priority=detail.get("priority"),
        priority_strategy=detail.get("priority_strategy"),
        cascade=cascade_settings(manifest),
        llm_call=call,
    )


def _cascade_step(
    events_path: Path, parent_id: str | None, url: str, detail: dict[str, Any]
) -> CascadeStep:
    if parent_id is None:
        return "seed"
    if not detail:
        return "not_recorded"
    if detail.get("llm_score") is not None:
        return "sent_to_llm"
    for message in _messages(events_path, ("CANDIDATE_EVALUATED",), parent_id):
        if message.get("parent_id") != parent_id or message.get("decision") != "trusted_no_llm":
            continue
        if any(candidate.get("url") == url for candidate in message["candidates"]):
            return "trusted_without_llm"
    return "llm_gave_no_score"


def cascade_settings(manifest: dict[str, Any] | None) -> CascadeSettings | None:
    """The cut-offs the crawl started with, or None when its manifest does not hold them."""
    settings = (manifest or {}).get("runtime_config") or {}
    try:
        return CascadeSettings.model_validate(settings.get("scoring_cascade"))
    except ValidationError:
        logger.info("The manifest does not hold the cascade settings of this run")
        return None


def _scoring_call(path: Path, parent_id: str, url: str) -> LlmCallView | None:
    """The last call that asked about ``url`` among those made for the page it was found on."""
    found = None
    for record in recorded_calls(path, parent_id):
        asked = map(unquote, full_candidate_urls(record.rendered_prompt or ""))
        if url in asked:
            found = record
    if found is None:
        return None
    return LlmCallView.model_validate(found.model_dump(include=set(LlmCallView.model_fields)))


def recorded_calls(path: Path, node_id: str | None = None) -> Iterator[LlmCallRecord]:
    """The LLM calls of a run, or only those made for one page, oldest first."""
    if not path.is_file():
        return
    with path.open(encoding="utf-8") as lines:
        for line in lines:
            if node_id is not None and f'"node_id":"{node_id}"' not in line:
                continue
            try:
                yield LlmCallRecord.model_validate_json(line)
            except ValidationError:
                logger.warning("A line of %s cannot be read and is left out", path)


def _messages(path: Path, types: tuple[str, ...], node_id: str) -> Iterator[dict[str, Any]]:
    """The messages of these types that mention the page. A log can hold a hundred thousand
    lines, so a line is only parsed when both appear in its text."""
    marks = [json.dumps(message_type).encode() for message_type in types]
    quoted_id = json.dumps(node_id).encode()
    with path.open("rb") as log:
        for line in log:
            if quoted_id not in line or not any(mark in line for mark in marks):
                continue
            try:
                message = json.loads(line)
            except ValueError:
                continue  # the last line of a crawl that was killed, or is still written
            if message.get("type") in types:
                yield message
