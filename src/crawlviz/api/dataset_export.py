"""The export of a dataset as lines of a file, for the export route and the command line."""

from collections.abc import Callable, Iterator
from functools import cache

from crawlviz.config import RuntimePaths
from crawlviz.runs import RunNotFoundError, RunStore, RunUnreadableError
from crawlviz.storage import Datasets, ExportFormat, write_export


def export_lines(
    paths: RuntimePaths, dataset_id: str, run_id: str | None, export_format: ExportFormat
) -> Iterator[str]:
    """Every record of the dataset, or of one run of it, one line at a time.

    Raises:
        DatasetNotFoundError: At once, not on the first line.
    """
    fields, records = Datasets(paths.items_db).stream_records(dataset_id, run_id=run_id)
    return write_export(fields, records, export_format, _run_mode_reader(paths))


def _run_mode_reader(paths: RuntimePaths) -> Callable[[str], str | None]:
    """Reads the mode of a run from its manifest, once for each run."""
    store = RunStore(paths.export_dir)

    @cache
    def run_mode_of(run_id: str) -> str | None:
        try:
            return store.load_run(run_id).summary.mode
        except (RunNotFoundError, RunUnreadableError):
            return None  # the run was deleted, or its files are damaged: the mode is unknown

    return run_mode_of
