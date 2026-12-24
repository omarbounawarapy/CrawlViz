"""What the list of recorded runs says about one run, read from its folder.

The manifest says what the run was started with, the last messages of the event log how it
went. Only the end of the log is read, so a list of runs does not read every recorded crawl.
"""

import json
import logging
from collections.abc import Iterator
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from crawlviz.contracts import (
    RERUN_OF_KEY,
    RUN_MODE_KEY,
    SchemaVersionError,
    StoredFormatError,
    load_run_manifest,
)
from crawlviz.runs.event_recorder import EVENTS_FILE_NAME, MANIFEST_FILE_NAME
from crawlviz.runs.manifest_redaction import redact_manifest

logger = logging.getLogger(__name__)

# How much of the end of an event log is read for the figures of a run.
LOG_TAIL_BYTES = 1024 * 1024

# Why a run cannot be opened: it recorded no events, a newer CrawlViz wrote it, or its
# manifest is damaged. The UI turns the code into words.
RunProblem = Literal["no_recording", "newer_format", "unreadable"]


class RunSummary(BaseModel):
    """One recorded run. A figure is null when the recording does not hold it."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    blueprint_name: str | None = None
    topic: str | None = None
    # Unix seconds.
    started_at: float
    mode: str | None = None
    model: str | None = None
    # The run this one repeats.
    rerun_of: str | None = None
    pages_found: int | None = None
    pages_fetched: int | None = None
    # Pages whose links the crawl went on to follow.
    pages_expanded: int | None = None
    llm_calls: int | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    duration_seconds: float | None = None
    # Why the crawl stopped; null when it runs or ended without saying so.
    end_reason: str | None = None
    # The crawl still writes this run.
    recording: bool = False
    size_bytes: int
    problem: RunProblem | None = None


# Any: a manifest is a JSON object whose blueprint and settings have their own schemas.
def read_manifest(run_dir: Path) -> dict[str, Any] | None:
    """The run's manifest at the current version with secrets removed; None when it has none.

    Raises:
        SchemaVersionError: If a newer CrawlViz wrote it.
        StoredFormatError, ValueError, OSError: If it is damaged or cannot be read.
    """
    path = run_dir / MANIFEST_FILE_NAME
    if not path.is_file():
        return None
    stored = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(stored, dict):
        raise StoredFormatError("The run manifest is not a JSON object.")
    # Redacted when written; once more for runs recorded before a rule was added.
    return redact_manifest(load_run_manifest(stored))


def summarize_run(run_dir: Path, *, recording: bool = False) -> RunSummary:
    """What the list says about the run in ``run_dir``."""
    events_path = run_dir / EVENTS_FILE_NAME
    summary = RunSummary(
        run_id=run_dir.name,
        started_at=started_at(run_dir),
        recording=recording,
        size_bytes=sum(entry.stat().st_size for entry in run_dir.iterdir() if entry.is_file()),
        problem=None if events_path.is_file() else "no_recording",
    )
    try:
        manifest = read_manifest(run_dir)
    except SchemaVersionError:
        return summary.model_copy(update={"problem": "newer_format"})
    except (StoredFormatError, ValueError, OSError):
        logger.warning("The manifest of run %s cannot be read", run_dir.name, exc_info=True)
        return summary.model_copy(update={"problem": "unreadable"})
    return summary.model_copy(update=_started_with(manifest or {}) | _went(events_path))


def started_at(run_dir: Path) -> float:
    """When the run began: its manifest is written once, before the first page."""
    manifest = run_dir / MANIFEST_FILE_NAME
    return (manifest if manifest.is_file() else run_dir).stat().st_mtime


def _started_with(manifest: dict[str, Any]) -> dict[str, Any]:
    blueprint = manifest.get("blueprint")
    blueprint = blueprint if isinstance(blueprint, dict) else {}
    return {
        "blueprint_name": _text(blueprint.get("blueprint_id")),
        "topic": _text(blueprint.get("target_topic")),
        "mode": _text(manifest.get(RUN_MODE_KEY)),
        "model": _text(manifest.get("llm_model")),
        "rerun_of": _text(manifest.get(RERUN_OF_KEY)),
    }


def _text(value: object) -> str | None:
    return value if isinstance(value, str) and value else None


def _went(events_path: Path) -> dict[str, Any]:
    """The figures of the run, from the newest messages that carry them."""
    figures: dict[str, Any] = {}
    llm_seen = False
    for message in _last_messages(events_path):
        if message.get("type") == "CRAWL_STOPPED" and "end_reason" not in figures:
            metrics = message.get("metrics") or {}
            figures |= {
                "end_reason": message.get("reason"),
                "duration_seconds": message.get("duration"),
                "pages_found": metrics.get("nodes_created"),
                "pages_fetched": metrics.get("nodes_fetched"),
                "pages_expanded": metrics.get("nodes_expanded"),
            }
        entry = message.get("entry") or {}
        if entry.get("subsystem") == "llm" and not llm_seen:
            llm_seen = True
            facts = entry.get("facts") or {}
            figures |= {
                "llm_calls": facts.get("calls"),
                "input_tokens": facts.get("input_tokens"),
                "output_tokens": facts.get("output_tokens"),
            }
        if llm_seen and "end_reason" in figures:
            break
    return figures


def _last_messages(events_path: Path) -> Iterator[dict[str, Any]]:
    """The messages at the end of the log, newest first. A line cut short, by the start of
    the tail or by a crawl that was killed, is left out."""
    if not events_path.is_file():
        return
    with events_path.open("rb") as log:
        log.seek(max(0, events_path.stat().st_size - LOG_TAIL_BYTES))
        lines = log.read(LOG_TAIL_BYTES).splitlines()
    for line in reversed(lines):
        try:
            message = json.loads(line)
        except ValueError:
            continue
        if isinstance(message, dict):
            yield message
