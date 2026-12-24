"""`crawlviz` runs crawls and reads their results through the services the API uses."""

import asyncio
import json
import signal
import sqlite3
from importlib import import_module
from pathlib import Path
from typing import Any

import pytest

from crawlviz.cli import backend_status, run_crawl
from crawlviz.cli import main as command
from crawlviz.cli.exit_codes import ExitCode
from crawlviz.cli.run_crawl import parse_overrides
from crawlviz.config import RuntimePaths
from crawlviz.contracts import dump_run_manifest
from crawlviz.crawl import CrawlController
from crawlviz.shared import CrawlvizError

RUN_ID = "demo-1"


@pytest.fixture
def paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> RuntimePaths:
    """One recorded run with one record."""
    paths = RuntimePaths.under(tmp_path)
    # The package exports the function `main`, which hides the module of the same name.
    monkeypatch.setattr(import_module("crawlviz.cli.main"), "default_runtime_paths", lambda: paths)
    run_dir = paths.export_dir / RUN_ID
    run_dir.mkdir(parents=True)
    manifest = {"blueprint": {"blueprint_id": "demo"}, "run_mode": "offline"}
    (run_dir / "manifest.json").write_text(json.dumps(dump_run_manifest(manifest)))
    (run_dir / "events.jsonl").write_text("{}\n")
    _add_records(paths, "x_org_demo")
    return paths


def _add_records(paths: RuntimePaths, table: str) -> None:
    db = sqlite3.connect(paths.items_db)
    db.execute(f"CREATE TABLE {table} (id TEXT, crawl_id TEXT, url TEXT, created_at TEXT, t TEXT)")
    db.execute(f"INSERT INTO {table} VALUES ('1', ?, 'https://x.org/', 'now', 'a word')", (RUN_ID,))
    db.commit()
    db.close()


def test_runs_lists_the_recorded_runs(
    paths: RuntimePaths, capsys: pytest.CaptureFixture[str]
) -> None:
    assert command(["runs"]) == ExitCode.OK
    header, row = capsys.readouterr().out.splitlines()
    assert header.startswith("RUN") and row.startswith(RUN_ID) and "offline" in row

    command(["runs", "--json"])
    assert json.loads(capsys.readouterr().out)["run_id"] == RUN_ID


def test_export_writes_the_records_of_the_run(
    paths: RuntimePaths, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert command(["export", RUN_ID]) == ExitCode.OK
    printed = capsys.readouterr().out
    assert "a word" in printed and "offline" in printed

    file = tmp_path / "records.csv"
    command(["export", RUN_ID, "--output", str(file)])
    assert file.read_bytes().decode().splitlines() == printed.splitlines()


def test_export_asks_which_dataset_when_there_are_two(
    paths: RuntimePaths, capsys: pytest.CaptureFixture[str]
) -> None:
    _add_records(paths, "y_org_demo")
    assert command(["export", RUN_ID]) == ExitCode.REFUSED
    assert "--dataset: x_org_demo, y_org_demo" in capsys.readouterr().err
    assert command(["export", RUN_ID, "--dataset", "y_org_demo"]) == ExitCode.OK


def test_an_unknown_run_is_refused_in_words(
    paths: RuntimePaths, capsys: pytest.CaptureFixture[str]
) -> None:
    assert command(["export", "nope"]) == ExitCode.REFUSED
    said = capsys.readouterr().err
    assert said.startswith("crawlviz: ") and "Traceback" not in said


def test_overrides_are_nested_and_read_as_json_or_text() -> None:
    assert parse_overrides(["fetch.min_delay=2", "fetch.user_agent=me", "a.b.c=true"]) == {
        "fetch": {"min_delay": 2, "user_agent": "me"},
        "a": {"b": {"c": True}},
    }


@pytest.mark.parametrize("wrong", [["min_delay=2"], ["fetch.min_delay"], ["a.b=1", "a.b.c=2"]])
def test_a_malformed_override_is_refused(wrong: list[str]) -> None:
    with pytest.raises(ValueError, match="sett"):
        parse_overrides(wrong)


class _FakeCrawl:
    """Ends by itself, fails, or waits for the stop."""

    crawl_id = RUN_ID

    def __init__(self, end: str) -> None:
        self.end = end
        self.stopped = asyncio.Event()

    async def start(self) -> None:
        if self.end == "fail":
            raise RuntimeError("broken")
        if self.end == "wait":
            signal.raise_signal(signal.SIGINT)
            await self.stopped.wait()

    async def request_stop(self) -> bool:
        return False


@pytest.mark.parametrize(
    ("end", "code", "printed"),
    [
        ("finish", ExitCode.OK, f"{RUN_ID}\n"),
        ("fail", ExitCode.CRAWL_FAILED, ""),
        ("wait", ExitCode.STOPPED, f"{RUN_ID}\n"),
    ],
)
def test_the_exit_code_says_how_the_crawl_ended(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    end: str,
    code: ExitCode,
    printed: str,
) -> None:
    async def prepare(controller: CrawlController, request: Any) -> Any:
        assert request.template_name == "demo.json"
        return request

    def launch(controller: CrawlController, prepared: Any) -> str:
        controller.start("demo.json", lambda: _FakeCrawl(end), RUN_ID)
        return RUN_ID

    monkeypatch.setattr(run_crawl, "prepare_crawl", prepare)
    monkeypatch.setattr(run_crawl, "launch_crawl", launch)

    assert command(["run", "demo"]) == code
    assert capsys.readouterr().out == printed


def test_a_crawl_that_cannot_start_says_why(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    async def prepare(controller: CrawlController, request: Any) -> Any:
        raise CrawlvizError("No key is saved.")

    monkeypatch.setattr(run_crawl, "prepare_crawl", prepare)

    assert command(["run", "demo"]) == ExitCode.REFUSED
    assert capsys.readouterr().err == "crawlviz: No key is saved.\n"


def test_status_shows_the_state_and_the_pages(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    reply = {"state": "running", "crawl_id": RUN_ID, "pages": {"fetched": 3, "found": 9}}
    monkeypatch.setenv("CRAWLVIZ_API_TOKEN", "t")
    monkeypatch.setattr(backend_status, "_get", lambda url, token=None: reply)

    assert command(["status"]) == ExitCode.OK
    assert capsys.readouterr().out == f"running  {RUN_ID}\n3 pages fetched, 9 found\n"


@pytest.mark.parametrize("url", ["http://127.0.0.1:1", "file:///etc/passwd"])
def test_status_without_a_backend_says_what_to_do(
    url: str, capsys: pytest.CaptureFixture[str]
) -> None:
    assert command(["status", "--url", url]) == ExitCode.REFUSED
    assert url in capsys.readouterr().err
