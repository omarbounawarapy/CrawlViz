"""A run's manifest.json is a versioned record: the version is part of it."""

import json
from pathlib import Path
from typing import Any

from crawlviz.config.runtime_config import default_runtime_config
from crawlviz.contracts import load_run_manifest
from crawlviz.runs import EventRecorder, RunManifestWriter


def _write_manifest(run_dir: Path) -> dict[str, Any]:
    writer = RunManifestWriter(
        crawl_id="crawl-1",
        blueprint={"blueprint_id": "bp"},
        config=default_runtime_config(),
        model_information="model-x",
        git_sha="abc123",
        seed=7,
        fetch_concurrency=2,
        scoring_concurrency=3,
        stop_conditions={"max_nodes": 50, "stop_url": "", "priority_strategy": "balanced"},
    )
    recorder = EventRecorder(run_dir)
    writer.write(recorder)
    recorder.close()
    manifest: dict[str, Any] = json.loads((run_dir / "manifest.json").read_text(encoding="utf-8"))
    return manifest


def test_the_manifest_carries_the_schema_version(tmp_path: Path) -> None:
    assert _write_manifest(tmp_path / "run")["schema_version"] == 4


def test_the_manifest_keeps_every_field_it_had(tmp_path: Path) -> None:
    manifest = _write_manifest(tmp_path / "run")
    assert manifest["crawl_id"] == "crawl-1"
    assert manifest["seed"] == 7
    assert manifest["blueprint"] == {"blueprint_id": "bp"}
    assert manifest["scoring_concurrency"] == 3
    assert manifest["git_sha"] == "abc123"


def test_a_written_manifest_loads_back_unchanged(tmp_path: Path) -> None:
    manifest = _write_manifest(tmp_path / "run")
    assert load_run_manifest(manifest) == manifest


def test_the_manifest_records_the_stop_conditions_the_crawl_ran_with(tmp_path: Path) -> None:
    manifest = _write_manifest(tmp_path / "run")
    assert manifest["stop_conditions"] == {
        "max_nodes": 50,
        "stop_url": "",
        "priority_strategy": "balanced",
    }
