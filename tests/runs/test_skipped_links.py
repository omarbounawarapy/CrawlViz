"""Which links a page's recording says were skipped, and the reason it gives for each."""

import json
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from crawlviz.contracts import dump_run_manifest
from crawlviz.llm import LLM_CALLS_FILE_NAME, CallOutcome, LlmCallRecord, PromptBuilder
from crawlviz.runs import PageNotFoundError, RunStore, SkippedLinks
from crawlviz.shared import Link

RUN_ID = "demo-1"
SITE = "https://x.org/"
CASCADE = {
    "percentile_bucketing": True,
    "low_threshold": 0.3,
    "high_threshold": 0.7,
    "low_percentile": 25,
    "high_percentile": 75,
    "percentile_min_links": 5,
    "high_score_llm_fraction": 0.2,
    "low_score_sample_fraction": 0.1,
}
Message = dict[str, Any]


def added(node_id: str, path: str, parent: str | None = "0", depth: int = 1) -> Message:
    node = {"node_id": node_id, "url": SITE + path, "parent_id": parent, "depth": depth}
    return {"type": "NODE_ADDED", "node": node}


def state(node_id: str, name: str, **extra: int) -> Message:
    return {"type": "NODE_STATE_CHANGED", "node_id": node_id, "state": name, **extra}


def error(node_id: str, stage: str, error_type: str, message: str) -> Message:
    return {
        "type": "NODE_ERROR",
        "node_id": node_id,
        "stage": stage,
        "error_type": error_type,
        "error_message": message,
    }


def evaluated(decision: str, *paths: str) -> Message:
    links = [{"url": SITE + path, "nlp_score": 0.25, "nlp_breakdown": {}} for path in paths]
    return {
        "type": "CANDIDATE_EVALUATED",
        "parent_id": "0",
        "decision": decision,
        "candidates": links,
    }


def stopped(reason: str) -> Message:
    return {"type": "CRAWL_STOPPED", "reason": reason}


SEED = added("0", "", parent=None, depth=0)

Skipped = Callable[..., SkippedLinks]


@pytest.fixture
def skipped(tmp_path: Path) -> Skipped:
    """Reads the skipped links of page 0 from a run with these messages."""

    def read(
        *messages: Message,
        asked: tuple[str, ...] = (),
        sample: float = 0.1,
        max_depth: int = 6,
        running: bool = False,
    ) -> SkippedLinks:
        run_dir = tmp_path / RUN_ID
        run_dir.mkdir()
        manifest = {
            "runtime_config": {"scoring_cascade": CASCADE | {"low_score_sample_fraction": sample}},
            "stop_conditions": {"max_depth": max_depth},
        }
        (run_dir / "manifest.json").write_text(json.dumps(dump_run_manifest(manifest)))
        lines = [json.dumps(message) for message in (SEED, *messages)]
        (run_dir / "events.jsonl").write_text("\n".join(lines) + "\n")
        if asked:
            (run_dir / LLM_CALLS_FILE_NAME).write_text(_call(asked) + "\n")
        store = RunStore(tmp_path, recording_id=RUN_ID if running else None)
        return store.skipped_links(RUN_ID, "0")

    return read


def _call(paths: tuple[str, ...]) -> str:
    links = [Link(url=SITE + path, anchor=path, context="") for path in paths]
    record = LlmCallRecord(
        node_id="0",
        provider="offline",
        model="scripted",
        started_at=datetime(2026, 12, 24, tzinfo=UTC),
        latency_ms=1,
        attempts=1,
        input_tokens=1,
        output_tokens=1,
        cache_hit=False,
        outcome=CallOutcome.OK,
        rendered_prompt=PromptBuilder("topic", "TOPICAL").build_prompt(links, SITE),
    )
    return record.model_dump_json()


def reasons(result: SkippedLinks) -> dict[str, str]:
    return {link.url.removeprefix(SITE): link.reason for link in result.links}


@pytest.mark.parametrize(("sample", "reason"), [(0.1, "not_sampled"), (0.0, "below_cutoff")])
def test_a_link_under_the_cut_off_says_whether_it_could_have_been_sampled(
    skipped: Skipped, sample: float, reason: str
) -> None:
    result = skipped(evaluated("dropped", "low"), stopped("X"), sample=sample)
    assert reasons(result) == {"low": reason}
    assert result.links[0].nlp_score == 0.25


def test_a_scored_link_that_is_no_page_was_a_duplicate(skipped: Skipped) -> None:
    other = added("5", "elsewhere", parent="3", depth=2)
    result = skipped(
        other, added("1", "kept"), state("1", "FETCHED"), stopped("X"), asked=("elsewhere", "kept")
    )
    assert reasons(result) == {"elsewhere": "duplicate"}


def test_links_of_the_deepest_pages_are_cut_by_depth(skipped: Skipped) -> None:
    result = skipped(evaluated("trusted_no_llm", "high"), stopped("X"), asked=("mid",), max_depth=0)
    assert reasons(result) == {"high": "depth_limit", "mid": "depth_limit"}


def test_links_whose_scoring_never_worked_say_so(skipped: Skipped) -> None:
    failure = error("0", "scoring", "TimeoutError", "The LLM did not answer.")
    result = skipped(failure, stopped("X"), asked=("mid",))
    assert reasons(result) == {"mid": "retries_exhausted"}
    assert result.links[0].error == "The LLM did not answer."


def test_pages_that_could_not_be_fetched_name_the_cause(skipped: Skipped) -> None:
    result = skipped(
        added("1", "private"),
        added("2", "gone"),
        added("3", "flaky"),
        error("1", "request", "RobotsDisallowed", "disallowed by robots.txt"),
        error("2", "request", "HttpError", "HTTP 404"),
        error("3", "request", "TimeoutError", "timed out"),
        error("3", "request", "TimeoutError", "timed out"),
        stopped("X"),
    )
    assert reasons(result) == {
        "private": "robots_disallowed",
        "gone": "fetch_failed",
        "flaky": "retries_exhausted",
    }


@pytest.mark.parametrize(
    ("stop", "reason"),
    [("MAX_NODES_REACHED", "budget_exhausted"), ("USER_STOPPED", "unfetched_at_stop")],
)
def test_a_page_never_reached_says_what_ended_the_crawl(
    skipped: Skipped, stop: str, reason: str
) -> None:
    result = skipped(added("1", "waiting"), stopped(stop))
    assert reasons(result) == {"waiting": reason}


def test_a_running_crawl_has_undecided_links(skipped: Skipped) -> None:
    result = skipped(
        added("1", "waiting"),
        added("2", "flaky"),
        error("2", "request", "TimeoutError", "timed out"),
        evaluated("dropped", "low"),
        asked=("mid",),
        running=True,
    )
    assert reasons(result) == {"low": "not_sampled"}
    assert result.undecided == 3


def test_links_found_before_are_counted(skipped: Skipped) -> None:
    result = skipped(state("0", "FILTERED", links_accepted=1, links_rejected=4), stopped("X"))
    assert (result.already_found, result.links) == (4, [])


def test_a_page_the_run_does_not_have_is_an_error(skipped: Skipped, tmp_path: Path) -> None:
    skipped(stopped("X"))
    with pytest.raises(PageNotFoundError):
        RunStore(tmp_path).skipped_links(RUN_ID, "9")
