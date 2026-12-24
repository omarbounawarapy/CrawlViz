"""`crawlviz runs` and `crawlviz export`: what earlier crawls recorded and extracted."""

from collections.abc import Iterator
from datetime import UTC, datetime

from crawlviz.api.dataset_export import export_lines
from crawlviz.config import RuntimePaths
from crawlviz.runs import RunStore, RunSummary
from crawlviz.storage import Datasets, ExportFormat

COLUMNS = ("RUN", "STARTED (UTC)", "MODE", "FETCHED", "ENDED")
NOT_RECORDED = "-"


class NothingToExportError(Exception):
    """The run has no records, or records in more than one dataset."""


def run_table(runs: list[RunSummary]) -> Iterator[str]:
    """The runs as aligned columns, the header first."""
    rows = [COLUMNS, *(_row(run) for run in runs)]
    widths = [max(len(row[column]) for row in rows) for column in range(len(COLUMNS))]
    for row in rows:
        yield "  ".join(cell.ljust(width) for cell, width in zip(row, widths, strict=True)).rstrip()


def _row(run: RunSummary) -> tuple[str, ...]:
    started = datetime.fromtimestamp(run.started_at, UTC).strftime("%Y-%m-%d %H:%M")
    fetched = NOT_RECORDED if run.pages_fetched is None else str(run.pages_fetched)
    ended = "recording" if run.recording else run.end_reason or run.problem or NOT_RECORDED
    return (run.run_id, started, run.mode or NOT_RECORDED, fetched, ended)


def export_run(
    paths: RuntimePaths, run_id: str, export_format: ExportFormat, dataset_id: str | None
) -> Iterator[str]:
    """The lines of the export of one run, the same as the Data page's.

    Raises:
        RunNotFoundError, DatasetNotFoundError, NothingToExportError: Before the first line.
    """
    RunStore(paths.export_dir).load_run(run_id)
    chosen = dataset_id if dataset_id is not None else _only_dataset(paths, run_id)
    return export_lines(paths, chosen, run_id, export_format)


def _only_dataset(paths: RuntimePaths, run_id: str) -> str:
    holding = [
        dataset.dataset_id
        for dataset in Datasets(paths.items_db).list_datasets()
        if any(run.run_id == run_id for run in dataset.runs)
    ]
    if not holding:
        raise NothingToExportError(f"The run {run_id} extracted no records.")
    if len(holding) > 1:
        raise NothingToExportError(
            f"The run {run_id} has records in {len(holding)} datasets. Choose one with "
            f"--dataset: {', '.join(holding)}."
        )
    return holding[0]
