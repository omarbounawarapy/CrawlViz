"""What the comparison of two recorded runs says they were started with and reached."""

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from crawlviz.contracts import dump_run_manifest
from crawlviz.llm import LLM_CALLS_FILE_NAME, CallOutcome, LlmCallRecord
from crawlviz.runs import RunNotFoundError, RunStore

SITE = "https://x.org/"
MANIFEST: dict[str, Any] = {
    "crawl_id": "ignored",
    "seed": 1,
    "git_sha": "abc",
    "run_mode": "offline",
    "blueprint": {"target_topic": "a", "stop_conditions": {"max_nodes": 5}},
    "runtime_config": {"fetch": {"min_delay": 1.0, "retry_codes": [429]}},
    "stop_conditions": {"max_nodes": 5, "max_depth": 6},
}


def _record(
    root: Path,
    run_id: str,
    fetched: dict[str, float],
    *,
    manifest: dict[str, Any] | None = MANIFEST,
    prompts: tuple[str, ...] = (),
) -> None:
    """A run that found one page it did not fetch, and fetched these, each with its priority."""
    run_dir = root / run_id
    run_dir.mkdir()
    if manifest is not None:
        (run_dir / "manifest.json").write_text(json.dumps(dump_run_manifest(manifest)))
    messages: list[dict[str, Any]] = []
    for number, (path, priority) in enumerate({"left": 0.9, **fetched}.items()):
        node = {"node_id": str(number), "url": SITE + path, "depth": 1, "priority": priority}
        messages.append({"type": "NODE_ADDED", "node": node})
        if path in fetched:
            messages.append(
                {"type": "NODE_STATE_CHANGED", "node_id": str(number), "state": "FETCHED"}
            )
    lines = [json.dumps(message) for message in messages]
    (run_dir / "events.jsonl").write_text("\n".join([*lines, '{"type": "NODE_ADDED", "no']))
    if prompts:
        calls = [_call(prompt).model_dump_json() for prompt in prompts]
        (run_dir / LLM_CALLS_FILE_NAME).write_text("\n".join(calls) + "\n")


def _call(prompt_hash: str) -> LlmCallRecord:
    return LlmCallRecord(
        provider="offline",
        model="scripted",
        started_at=datetime(2026, 12, 24, tzinfo=UTC),
        latency_ms=1,
        attempts=1,
        outcome=CallOutcome.OK,
        prompt_hash=prompt_hash,
    )


def test_it_names_the_inputs_that_differ_and_only_those(tmp_path: Path) -> None:
    changed = MANIFEST | {
        "crawl_id": "other",
        "seed": 2,
        "blueprint": {"target_topic": "b", "stop_conditions": {}},
        "runtime_config": {"fetch": {"min_delay": 4.0, "retry_codes": [429], "new": True}},
        "stop_conditions": {"max_nodes": 5, "max_depth": 3},
    }
    _record(tmp_path, "a", {})
    _record(tmp_path, "b", {}, manifest=changed)

    compared = RunStore(tmp_path).compare("a", "b")

    assert compared.inputs_known
    assert [(d.area, d.path, d.first, d.second) for d in compared.differences] == [
        ("run", "seed", 1, 2),
        ("run", "stop_conditions.max_depth", 6, 3),
        ("blueprint", "target_topic", "a", "b"),
        ("settings", "fetch.min_delay", 1.0, 4.0),
        ("settings", "fetch.new", None, True),
    ]


def test_it_lists_the_pages_only_one_run_fetched_best_first(tmp_path: Path) -> None:
    _record(tmp_path, "a", {"both": 0.5, "low": 0.1, "high": 0.8})
    _record(tmp_path, "b", {"other": 0.3, "both": 0.6})

    compared = RunStore(tmp_path).compare("a", "b")

    assert compared.fetched_by_both == 1
    assert [page.url for page in compared.only_first] == [SITE + "high", SITE + "low"]
    assert [page.url for page in compared.only_second] == [SITE + "other"]
    assert (compared.first.run_id, compared.second.run_id) == ("a", "b")


def test_it_counts_the_prompts_both_runs_sent(tmp_path: Path) -> None:
    _record(tmp_path, "a", {}, prompts=("p1", "p2", "p2"))
    _record(tmp_path, "b", {}, prompts=("p2", "p3", "p4"))
    _record(tmp_path, "silent", {})
    store = RunStore(tmp_path)

    prompts = store.compare("a", "b").prompts

    assert prompts is not None
    assert (prompts.first, prompts.second, prompts.both) == (2, 3, 1)
    assert store.compare("silent", "silent").prompts is None


def test_a_run_without_a_manifest_is_compared_by_its_pages(tmp_path: Path) -> None:
    _record(tmp_path, "a", {"one": 0.5})
    _record(tmp_path, "b", {}, manifest=None)

    compared = RunStore(tmp_path).compare("a", "b")

    assert (compared.inputs_known, compared.differences) == (False, [])
    assert len(compared.only_first) == 1


def test_a_run_that_is_gone_is_an_error(tmp_path: Path) -> None:
    _record(tmp_path, "a", {})
    with pytest.raises(RunNotFoundError):
        RunStore(tmp_path).compare("a", "gone")
