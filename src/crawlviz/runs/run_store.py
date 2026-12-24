"""The recorded runs on disk: list them, open one, delete one and bring it back.

A run is a folder in the export folder, named by its crawl id. Deleting moves it to a trash
folder beside the runs, and it is removed for good once `RUN_TRASH_TTL_SECONDS` have passed.
Every method reads or writes files, so call them from a worker thread, not the event loop.
"""

import shutil
import time
from collections.abc import Iterator
from http import HTTPStatus
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict

from crawlviz.contracts import SchemaVersionError, StoredFormatError
from crawlviz.llm import LLM_CALLS_FILE_NAME, LlmCallRecord
from crawlviz.runs.event_recorder import EVENTS_FILE_NAME
from crawlviz.runs.run_comparison import ComparedRun, RunComparison, compare_runs
from crawlviz.runs.run_summary import RunSummary, read_manifest, started_at, summarize_run
from crawlviz.runs.score_explanation import ScoreExplanation, explain_score, recorded_calls
from crawlviz.runs.skipped_links import SkippedLinks, skipped_links
from crawlviz.shared import CrawlvizError, ErrorCode

TRASH_DIR_NAME = ".trash"
# Longer than the undo message stays on screen, short enough that a deleted run is soon gone.
RUN_TRASH_TTL_SECONDS = 600
READ_CHUNK_BYTES = 64 * 1024


class RunNotFoundError(CrawlvizError):
    code = ErrorCode.RUN_NOT_FOUND
    http_status = HTTPStatus.NOT_FOUND

    def __init__(self, run_id: str) -> None:
        super().__init__(
            "There is no recorded run with this id. It may have been deleted; "
            "reload the list of runs.",
            params={"run_id": run_id},
        )


class RunInProgressError(CrawlvizError):
    code = ErrorCode.RUN_IN_PROGRESS
    http_status = HTTPStatus.CONFLICT


class RunUnreadableError(CrawlvizError):
    code = ErrorCode.RUN_UNREADABLE
    http_status = HTTPStatus.CONFLICT


class PageNotFoundError(CrawlvizError):
    code = ErrorCode.PAGE_NOT_FOUND
    http_status = HTTPStatus.NOT_FOUND


class RunPage(BaseModel):
    """One page of the list, newest run first, and how many runs there are."""

    model_config = ConfigDict(extra="forbid")

    total: int
    runs: list[RunSummary]


class RunDetail(BaseModel):
    """One run with everything it was started with; the manifest is null when it has none."""

    model_config = ConfigDict(extra="forbid")

    summary: RunSummary
    # Any: the stored manifest, whose blueprint and settings have their own schemas.
    manifest: dict[str, Any] | None


class RunStore:
    """The runs recorded under ``export_dir``. ``recording_id`` is the run a crawl is
    writing now, which can be read but not deleted."""

    def __init__(self, export_dir: Path, *, recording_id: str | None = None) -> None:
        self._export_dir = export_dir
        self._trash_dir = export_dir / TRASH_DIR_NAME
        self._recording_id = recording_id

    def list_runs(self, *, limit: int, offset: int = 0) -> RunPage:
        self.purge_trash()
        newest_first = sorted(self._run_dirs(), key=started_at, reverse=True)
        page = newest_first[offset : offset + limit]
        return RunPage(total=len(newest_first), runs=[self._summary(run_dir) for run_dir in page])

    def load_run(self, run_id: str) -> RunDetail:
        """The run and its manifest.

        Raises:
            RunNotFoundError: If there is no such run.
            RunUnreadableError: If its manifest is damaged or from a newer CrawlViz.
        """
        run_dir = self._run_dir(run_id)
        try:
            manifest = read_manifest(run_dir)
        except SchemaVersionError as exc:
            raise RunUnreadableError(str(exc), params={"run_id": run_id}) from exc
        except (StoredFormatError, ValueError, OSError) as exc:
            raise RunUnreadableError(
                "The manifest of this run is damaged, so it cannot be opened. "
                "Its files are still in the export folder.",
                params={"run_id": run_id},
            ) from exc
        return RunDetail(summary=self._summary(run_dir), manifest=manifest)

    def stream_events(self, run_id: str) -> Iterator[bytes]:
        """The run's event log in chunks: one wire message a line, as the UI received them.
        A crawl that still writes it is read up to where the log ended at the start.

        Raises:
            RunNotFoundError, RunUnreadableError: Before the first chunk.
        """
        self.load_run(run_id)
        events_path = self._events_path(run_id)
        return _read_chunks(events_path, events_path.stat().st_size)

    def compare(self, first_id: str, second_id: str) -> RunComparison:
        """How two runs differ in what they were started with and in the pages they reached.

        Raises:
            RunNotFoundError, RunUnreadableError: If one of them cannot be read.
        """
        return compare_runs(self._compared(first_id), self._compared(second_id))

    def _compared(self, run_id: str) -> ComparedRun:
        run = self.load_run(run_id)
        run_dir = self._events_path(run_id).parent
        return ComparedRun(run_dir=run_dir, summary=run.summary, manifest=run.manifest)

    def llm_calls(self, run_id: str) -> Iterator[LlmCallRecord]:
        """The run's recorded LLM calls, oldest first; none when it kept no call file.

        Raises:
            RunNotFoundError: If there is no such run.
        """
        return recorded_calls(self._run_dir(run_id) / LLM_CALLS_FILE_NAME)

    def explain_score(self, run_id: str, node_id: str) -> ScoreExplanation:
        """Why the page got its score.

        Raises:
            RunNotFoundError, RunUnreadableError: If the run cannot be read.
            PageNotFoundError: If the run has no such page.
        """
        manifest = self.load_run(run_id).manifest
        explanation = explain_score(self._events_path(run_id).parent, node_id, manifest)
        if explanation is None:
            raise _no_such_page(run_id, node_id)
        return explanation

    def skipped_links(self, run_id: str, node_id: str) -> SkippedLinks:
        """Which links of the page were not followed, and why.

        Raises:
            RunNotFoundError, RunUnreadableError: If the run cannot be read.
            PageNotFoundError: If the run has no such page.
        """
        manifest = self.load_run(run_id).manifest
        run_dir = self._events_path(run_id).parent
        running = run_id == self._recording_id
        skipped = skipped_links(run_dir, node_id, manifest, running=running)
        if skipped is None:
            raise _no_such_page(run_id, node_id)
        return skipped

    def delete_run(self, run_id: str) -> float:
        """Move the run to the trash; returns when it is removed for good, in Unix seconds.

        Raises:
            RunNotFoundError: If there is no such run.
            RunInProgressError: If a crawl is writing it.
        """
        run_dir = self._run_dir(run_id)
        if run_id == self._recording_id:
            raise RunInProgressError(
                "This run is still being recorded. Stop the crawl, then delete it.",
                params={"run_id": run_id},
            )
        self.purge_trash()
        deleted_at = int(time.time())
        self._trash_dir.mkdir(exist_ok=True)
        run_dir.rename(self._trash_dir / f"{deleted_at}_{run_id}")
        return float(deleted_at + RUN_TRASH_TTL_SECONDS)

    def restore_run(self, run_id: str) -> RunSummary:
        """Bring a deleted run back from the trash.

        Raises:
            RunNotFoundError: If it is not in the trash, or no longer.
        """
        self.purge_trash()
        for _, trashed_id, folder in self._trashed():
            if trashed_id == run_id:
                restored = self._export_dir / run_id
                folder.rename(restored)
                return self._summary(restored)
        raise RunNotFoundError(run_id)

    def purge_trash(self) -> None:
        """Remove the deleted runs whose time to be restored has passed."""
        oldest_kept = time.time() - RUN_TRASH_TTL_SECONDS
        for deleted_at, _, folder in self._trashed():
            if deleted_at < oldest_kept:
                shutil.rmtree(folder)

    def _events_path(self, run_id: str) -> Path:
        events_path = self._run_dir(run_id) / EVENTS_FILE_NAME
        if not events_path.is_file():
            raise RunUnreadableError(
                "This run recorded no events, so there is nothing to show.",
                params={"run_id": run_id},
            )
        return events_path

    def _summary(self, run_dir: Path) -> RunSummary:
        return summarize_run(run_dir, recording=run_dir.name == self._recording_id)

    def _run_dirs(self) -> list[Path]:
        if not self._export_dir.is_dir():
            return []
        return [
            entry
            for entry in self._export_dir.iterdir()
            if entry.is_dir() and not entry.is_symlink() and not entry.name.startswith(".")
        ]

    def _run_dir(self, run_id: str) -> Path:
        """The folder of a run that exists. The id comes from a URL, so it is only ever
        compared with the names in the export folder, never joined to a path."""
        for run_dir in self._run_dirs():
            if run_dir.name == run_id:
                return run_dir
        raise RunNotFoundError(run_id)

    def _trashed(self) -> list[tuple[int, str, Path]]:
        """When each run in the trash was deleted, its id and its folder."""
        if not self._trash_dir.is_dir():
            return []
        trashed = []
        for folder in self._trash_dir.iterdir():
            deleted_at, separator, run_id = folder.name.partition("_")
            if separator and deleted_at.isdigit():
                trashed.append((int(deleted_at), run_id, folder))
        return trashed


def _no_such_page(run_id: str, node_id: str) -> PageNotFoundError:
    return PageNotFoundError(
        "This run has no such page. Choose a page in the graph.",
        params={"run_id": run_id, "node_id": node_id},
    )


def _read_chunks(path: Path, size: int) -> Iterator[bytes]:
    with path.open("rb") as log:
        while size > 0 and (chunk := log.read(min(READ_CHUNK_BYTES, size))):
            size -= len(chunk)
            yield chunk
