"""A benchmark job counts the result files it has written so far."""

import os
from pathlib import Path

import pytest

from crawlviz.api import benchmark_jobs as jobs


@pytest.mark.parametrize(
    ("kind", "args", "counted"),
    [
        ("run", {}, ["new.json"]),
        ("run", {"results_dir": "benchmark/results/trial"}, ["trial.json"]),
        ("analyze", {}, []),
    ],
)
def test_only_files_written_since_the_start_of_a_run_count(
    kind: str,
    args: dict[str, str],
    counted: list[str],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    results = tmp_path / "benchmark" / "results"
    (results / "trial").mkdir(parents=True)
    monkeypatch.setattr(jobs, "ROOT", tmp_path)
    monkeypatch.setattr(jobs, "RESULTS_DIR", results)
    (results / "old.json").write_text("{}")
    job = jobs._Job(kind, jobs.build_command(kind, args), args)
    job.started = (results / "old.json").stat().st_mtime + 1
    for path in (results / "new.json", results / "trial" / "trial.json"):
        path.write_text("{}")
        os.utime(path, (job.started, job.started))

    assert job.snapshot()["new_results"] == counted
