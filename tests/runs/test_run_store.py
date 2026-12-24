"""The run store lists recorded crawls, opens them, and deletes with a way back."""

import json
import os
from pathlib import Path
from typing import Any

import pytest

from crawlviz.contracts import dump_run_manifest
from crawlviz.runs import (
    RUN_TRASH_TTL_SECONDS,
    RunInProgressError,
    RunNotFoundError,
    RunStore,
    RunUnreadableError,
)

MANIFEST = {
    "blueprint": {"blueprint_id": "wiki", "target_topic": "diabetes care"},
    "llm_model": "some/model",
    "run_mode": "live",
}
LLM_STATUS = {
    "type": "SUBSYSTEM_STATUS",
    "entry": {"subsystem": "llm", "facts": {"calls": 7, "input_tokens": 900, "output_tokens": 80}},
}
STOPPED = {
    "type": "CRAWL_STOPPED",
    "reason": "MAX_NODES_REACHED",
    "duration": 12.5,
    "metrics": {"nodes_created": 30, "nodes_fetched": 10, "nodes_expanded": 4},
}


def _record(
    export_dir: Path,
    run_id: str,
    events: list[dict[str, Any]] | None,
    manifest: dict[str, Any] | None = None,
    started: int = 1_000_000,
) -> Path:
    run_dir = export_dir / run_id
    run_dir.mkdir(parents=True)
    path = run_dir / "manifest.json"
    path.write_text(json.dumps(manifest or dump_run_manifest(MANIFEST)))
    os.utime(path, (started, started))
    if events is not None:
        lines = "".join(json.dumps(event) + "\n" for event in events)
        (run_dir / "events.jsonl").write_text(lines)
    return run_dir


def test_no_export_folder_is_an_empty_list(tmp_path: Path) -> None:
    assert RunStore(tmp_path / "none").list_runs(limit=5).total == 0


def test_a_run_is_summed_up_from_its_manifest_and_the_end_of_its_log(tmp_path: Path) -> None:
    earlier = {**LLM_STATUS, "entry": {"subsystem": "llm", "facts": {"calls": 1}}}
    _record(tmp_path, "wiki-1", [earlier, LLM_STATUS, STOPPED])

    (run,) = RunStore(tmp_path).list_runs(limit=5).runs

    assert (run.blueprint_name, run.topic, run.mode) == ("wiki", "diabetes care", "live")
    assert (run.pages_found, run.pages_fetched, run.pages_expanded) == (30, 10, 4)
    assert (run.llm_calls, run.input_tokens, run.output_tokens) == (7, 900, 80)
    assert (run.end_reason, run.duration_seconds, run.problem) == ("MAX_NODES_REACHED", 12.5, None)
    assert run.started_at == 1_000_000


def test_runs_come_newest_first_and_in_pages(tmp_path: Path) -> None:
    for day in range(4):
        _record(tmp_path, f"run-{day}", [], started=1_000_000 + day)

    page = RunStore(tmp_path).list_runs(limit=2, offset=1)

    assert page.total == 4
    assert [run.run_id for run in page.runs] == ["run-2", "run-1"]


def test_a_killed_crawl_with_a_half_written_line_still_lists(tmp_path: Path) -> None:
    run_dir = _record(tmp_path, "killed", [LLM_STATUS])
    with (run_dir / "events.jsonl").open("a") as log:
        log.write('{"type": "NODE_AD')

    (run,) = RunStore(tmp_path).list_runs(limit=5).runs

    assert (run.llm_calls, run.end_reason, run.problem) == (7, None, None)


def test_a_run_that_cannot_be_opened_says_why(tmp_path: Path) -> None:
    _record(tmp_path, "newer", [], manifest={"schema_version": 999})
    _record(tmp_path, "silent", None)
    (_record(tmp_path, "broken", []) / "manifest.json").write_text("{")
    store = RunStore(tmp_path)

    problems = {run.run_id: run.problem for run in store.list_runs(limit=5).runs}

    assert problems == {"newer": "newer_format", "silent": "no_recording", "broken": "unreadable"}
    for run_id in problems:
        with pytest.raises(RunUnreadableError):
            store.stream_events(run_id)


def test_the_event_log_is_served_as_it_was_written(tmp_path: Path) -> None:
    run_dir = _record(tmp_path, "wiki-1", [LLM_STATUS, STOPPED])
    served = b"".join(RunStore(tmp_path).stream_events("wiki-1"))
    assert served == (run_dir / "events.jsonl").read_bytes()


def test_secrets_in_an_old_manifest_are_not_served(tmp_path: Path) -> None:
    config = {"providers": {"openai_api_key": "sk-abcdefghijklmnopqrstuvwx"}}
    _record(tmp_path, "old", [], manifest={**MANIFEST, "runtime_config": config})
    assert "sk-abcdef" not in RunStore(tmp_path).load_run("old").model_dump_json()


@pytest.mark.parametrize("run_id", ["..", ".", "", ".trash", "../outside", "link", "missing"])
def test_an_id_only_ever_names_a_run_in_the_export_folder(tmp_path: Path, run_id: str) -> None:
    export_dir = tmp_path / "export"
    outside = _record(tmp_path, "outside", [STOPPED])
    _record(export_dir, "wiki-1", [])
    (export_dir / "link").symlink_to(outside, target_is_directory=True)
    store = RunStore(export_dir)
    for use in (store.load_run, store.stream_events, store.delete_run, store.restore_run):
        with pytest.raises(RunNotFoundError):
            use(run_id)
    assert outside.is_dir()


def test_a_deleted_run_leaves_the_list_and_can_come_back(tmp_path: Path) -> None:
    run_dir = _record(tmp_path, "wiki-1", [STOPPED])
    log = (run_dir / "events.jsonl").read_bytes()
    store = RunStore(tmp_path)

    store.delete_run("wiki-1")
    assert store.list_runs(limit=5).total == 0

    assert store.restore_run("wiki-1").run_id == "wiki-1"
    assert (run_dir / "events.jsonl").read_bytes() == log
    assert store.list_runs(limit=5).total == 1


def test_a_deleted_run_is_removed_for_good_once_its_time_has_passed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _record(tmp_path, "gone", [STOPPED])
    _record(tmp_path, "kept", [STOPPED])
    store = RunStore(tmp_path)
    restorable_until = store.delete_run("gone")

    monkeypatch.setattr("time.time", lambda: restorable_until + 1)

    assert [run.run_id for run in store.list_runs(limit=5).runs] == ["kept"]
    assert list((tmp_path / ".trash").iterdir()) == []
    with pytest.raises(RunNotFoundError):
        store.restore_run("gone")
    assert RUN_TRASH_TTL_SECONDS > 60


def test_the_run_being_recorded_can_be_read_but_not_deleted(tmp_path: Path) -> None:
    _record(tmp_path, "now", [LLM_STATUS])
    store = RunStore(tmp_path, recording_id="now")

    assert store.list_runs(limit=5).runs[0].recording
    assert b"".join(store.stream_events("now"))
    with pytest.raises(RunInProgressError):
        store.delete_run("now")
