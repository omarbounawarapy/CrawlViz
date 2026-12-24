"""Which links of a page were not followed, and why, put together from what its run recorded.

The event log holds the links the cascade decided on by itself and every page that was added;
`llm_calls.jsonl` holds the links the LLM was asked about. A link in neither list of pages was
cut after scoring, and the page it was found on tells by what.
"""

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any, Literal
from urllib.parse import unquote

from pydantic import BaseModel, ConfigDict

from crawlviz.fetch import ROBOTS_DISALLOWED, ROBOTS_UNREADABLE
from crawlviz.llm import LLM_CALLS_FILE_NAME, full_candidate_urls
from crawlviz.runs.event_recorder import EVENTS_FILE_NAME
from crawlviz.runs.score_explanation import (
    CascadeSettings,
    cascade_settings,
    recorded_calls,
)

# below_cutoff: its NLP score was under the lower cut-off
# not_sampled: the same, and it was not drawn for the sample of low links the LLM checks
# depth_limit: it is further from the seed than the crawl may go
# duplicate: the crawl had already added the page from another link
# robots_disallowed: the site's robots.txt does not allow it, or could not be read
# fetch_failed: the page answered with an error that a retry would not change
# retries_exhausted: every try to fetch it, or to score the links it was found among, failed
# budget_exhausted: the page limit was reached first
# unfetched_at_stop: the crawl ended for another reason first
SkipReason = Literal[
    "below_cutoff",
    "not_sampled",
    "depth_limit",
    "duplicate",
    "robots_disallowed",
    "fetch_failed",
    "retries_exhausted",
    "budget_exhausted",
    "unfetched_at_stop",
]

_ROBOTS_ERRORS = {ROBOTS_DISALLOWED, ROBOTS_UNREADABLE}
_PAGE_LIMIT_REACHED = "MAX_NODES_REACHED"
_FETCH_STAGE = "request"
_SCORING_STAGE = "scoring"
_READ_TYPES = (
    "NODE_ADDED",
    "NODE_SCORED_DETAIL",
    "NODE_STATE_CHANGED",
    "CANDIDATE_EVALUATED",
    "NODE_ERROR",
    "CRAWL_STOPPED",
)


class SkippedLink(BaseModel):
    """One link that was not followed. Scores are raw: NLP 0 to 1, LLM 0 to 100."""

    model_config = ConfigDict(extra="forbid")

    url: str
    reason: SkipReason
    nlp_score: float | None = None
    llm_score: float | None = None
    # The recorded error, when an error is the reason.
    error: str | None = None


class SkippedLinks(BaseModel):
    """The links of one page that were not followed."""

    model_config = ConfigDict(extra="forbid")

    node_id: str
    url: str
    links: list[SkippedLink]
    # Links the crawl had already found when it read the page. They were never scored, and
    # the run records only how many there were.
    already_found: int
    # Links of the page that are still waiting; always 0 once the crawl has ended.
    undecided: int
    cascade: CascadeSettings | None = None


class _RunLog:
    """What the event log says about one page, its links and the pages they led to."""

    def __init__(self, path: Path, node_id: str) -> None:
        self.node: dict[str, Any] | None = None
        self.children: dict[str, dict[str, Any]] = {}  # by page id
        self.details: dict[str, dict[str, Any]] = {}
        self.fetched: set[str] = set()
        self.failures: dict[str, list[dict[str, Any]]] = {}  # failed fetches, by page id
        self.page_urls: set[str] = set()
        self.candidates: dict[str, dict[str, Any]] = {}  # by address
        self.scoring_error: str | None = None
        self.already_found = 0
        self.stop_reason: str | None = None
        for message in _read(path):
            self._add(message, node_id)

    def _add(self, message: dict[str, Any], node_id: str) -> None:
        match message["type"]:
            case "NODE_ADDED":
                self._add_page(message["node"], node_id)
            case "NODE_SCORED_DETAIL" if message["node_id"] in self.children:
                self.details[message["node_id"]] = message
            case "NODE_STATE_CHANGED":
                self._add_state(message, node_id)
            case "CANDIDATE_EVALUATED" if message["parent_id"] == node_id:
                dropped = message["decision"] == "dropped"
                for candidate in message["candidates"]:
                    self.candidates[candidate["url"]] = candidate | {"dropped": dropped}
            case "NODE_ERROR":
                self._add_error(message, node_id)
            case "CRAWL_STOPPED":
                self.stop_reason = message["reason"]

    def _add_page(self, page: dict[str, Any], node_id: str) -> None:
        self.page_urls.add(page["url"])
        if page["node_id"] == node_id:
            self.node = page
        elif page.get("parent_id") == node_id:
            self.children[page["node_id"]] = page

    def _add_state(self, message: dict[str, Any], node_id: str) -> None:
        if message["state"] == "FETCHED":
            self.fetched.add(message["node_id"])
        elif message["node_id"] == node_id:
            self.already_found = message.get("links_rejected") or self.already_found

    def _add_error(self, message: dict[str, Any], node_id: str) -> None:
        if message["stage"] == _FETCH_STAGE:
            self.failures.setdefault(message["node_id"], []).append(message)
        elif message["stage"] == _SCORING_STAGE and message["node_id"] == node_id:
            self.scoring_error = message["error_message"]


def skipped_links(
    run_dir: Path, node_id: str, manifest: dict[str, Any] | None, *, running: bool
) -> SkippedLinks | None:
    """The skipped links of one page, or None when the run has no such page."""
    log = _RunLog(run_dir / EVENTS_FILE_NAME, node_id)
    if log.node is None:
        return None
    ended = log.stop_reason is not None or not running
    cascade = cascade_settings(manifest)
    asked = {
        unquote(url)
        for call in recorded_calls(run_dir / LLM_CALLS_FILE_NAME, node_id)
        for url in full_candidate_urls(call.rendered_prompt or "")
    }
    followed = {child["url"] for child in log.children.values()}
    dropped = [url for url, candidate in log.candidates.items() if candidate["dropped"]]
    # Sorted, so the same run always gives the same list.
    cut = sorted((asked | set(log.candidates)) - followed - set(dropped))

    links = [
        SkippedLink(
            url=url,
            reason=_cut_off_reason(cascade),
            nlp_score=log.candidates[url]["nlp_score"],
        )
        for url in dropped
        if url not in followed
    ]
    max_depth = ((manifest or {}).get("stop_conditions") or {}).get("max_depth")
    too_deep = max_depth is not None and log.node["depth"] >= max_depth
    decided = [_cut_link(url, log, too_deep=too_deep, ended=ended) for url in cut]
    decided += [_unfetched_page(node, log, ended=ended) for node in log.children.values()]
    links += [link for link in decided if link is not None]
    waiting = sum(1 for node_id in log.children if node_id not in log.fetched) + len(cut)
    return SkippedLinks(
        node_id=node_id,
        url=log.node["url"],
        links=links,
        already_found=log.already_found,
        undecided=waiting - sum(link is not None for link in decided),
        cascade=cascade,
    )


def _cut_off_reason(cascade: CascadeSettings | None) -> SkipReason:
    return "not_sampled" if cascade and cascade.low_score_sample_fraction > 0 else "below_cutoff"


def _cut_link(url: str, log: _RunLog, *, too_deep: bool, ended: bool) -> SkippedLink | None:
    """A link that was scored, or sent to be, and never became a page of this parent."""
    link = SkippedLink(
        url=url, reason="duplicate", nlp_score=log.candidates.get(url, {}).get("nlp_score")
    )
    if too_deep:
        return link.model_copy(update={"reason": "depth_limit"})
    if url in log.page_urls:
        return link
    if not ended:
        return None
    if log.scoring_error is not None:
        return link.model_copy(update={"reason": "retries_exhausted", "error": log.scoring_error})
    return link.model_copy(update={"reason": _stop_reason(log)})


def _unfetched_page(node: dict[str, Any], log: _RunLog, *, ended: bool) -> SkippedLink | None:
    """A link that became a page which was never fetched."""
    node_id = node["node_id"]
    if node_id in log.fetched:
        return None
    detail = log.details.get(node_id, {})
    link = SkippedLink(
        url=node["url"],
        reason="fetch_failed",
        nlp_score=detail.get("nlp_score"),
        llm_score=detail.get("llm_score"),
    )
    failures = log.failures.get(node_id, [])
    if failures and failures[-1]["error_type"] in _ROBOTS_ERRORS:
        return link.model_copy(
            update={"reason": "robots_disallowed", "error": failures[-1]["error_message"]}
        )
    if not ended:
        return None
    if not failures:
        return link.model_copy(update={"reason": _stop_reason(log)})
    reason: SkipReason = "retries_exhausted" if len(failures) > 1 else "fetch_failed"
    return link.model_copy(update={"reason": reason, "error": failures[-1]["error_message"]})


def _stop_reason(log: _RunLog) -> SkipReason:
    return "budget_exhausted" if log.stop_reason == _PAGE_LIMIT_REACHED else "unfetched_at_stop"


def _read(path: Path) -> Iterator[dict[str, Any]]:
    """The messages that matter here. Most lines are stage ticks, which are not parsed."""
    marks = [f'"type": "{message_type}"'.encode() for message_type in _READ_TYPES]
    with path.open("rb") as log:
        for line in log:
            if not any(mark in line for mark in marks):
                continue
            try:
                message = json.loads(line)
            except ValueError:
                continue  # the last line of a crawl that was killed, or is still written
            if message.get("type") in _READ_TYPES:
                yield message
