"""``/api/v2/datasets``: what the crawls extracted. List it, page through it, export it.

The routes are plain functions, so FastAPI runs them on worker threads: they read files.
"""

from collections.abc import Callable, Iterator
from functools import cache
from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict

from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.schemas import ErrorReply
from crawlviz.config import default_runtime_paths
from crawlviz.runs import RunNotFoundError, RunStore, RunUnreadableError
from crawlviz.storage import Dataset, Datasets, ExportFormat, RecordPage, write_export

DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 200
MEDIA_TYPES: dict[ExportFormat, str] = {
    "csv": "text/csv; charset=utf-8",
    "jsonl": "application/x-ndjson",
}
# Records are sent in groups: one message each would make a large export slow.
LINES_PER_CHUNK = 200

router = APIRouter(prefix=f"{API_V2_PREFIX}/datasets", tags=["datasets"])

ERROR_REPLIES: dict[int | str, dict[str, object]] = {HTTPStatus.NOT_FOUND: {"model": ErrorReply}}


class DatasetList(BaseModel):
    model_config = ConfigDict(extra="forbid")

    datasets: list[Dataset]


def _datasets() -> Datasets:
    return Datasets(default_runtime_paths().items_db)


@router.get("", response_model=DatasetList, operation_id="fetchDatasets")
def fetch_datasets() -> DatasetList:
    """Every dataset, with the runs that added to it."""
    return DatasetList(datasets=_datasets().list_datasets())


@router.get(
    "/{dataset_id}/records",
    response_model=RecordPage,
    operation_id="fetchRecords",
    responses=ERROR_REPLIES,
)
def fetch_records(
    dataset_id: str,
    run_id: str | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> RecordPage:
    """One page of the records, newest first; `run_id` keeps those of one run."""
    return _datasets().load_records(dataset_id, run_id=run_id, limit=limit, offset=offset)


@router.get(
    "/{dataset_id}/export",
    response_class=StreamingResponse,
    operation_id="fetchDatasetExport",
    responses=ERROR_REPLIES,
)
def fetch_dataset_export(
    dataset_id: str,
    export_format: Annotated[ExportFormat, Query(alias="format")] = "csv",
    run_id: str | None = None,
) -> StreamingResponse:
    """All records of the dataset, or of one run of it, as a file."""
    fields, records = _datasets().stream_records(dataset_id, run_id=run_id)
    lines = write_export(fields, records, export_format, _run_mode_reader())
    return StreamingResponse(_in_chunks(lines), media_type=MEDIA_TYPES[export_format])


def _run_mode_reader() -> Callable[[str], str | None]:
    """Reads the mode of a run from its manifest, once for each run."""
    store = RunStore(default_runtime_paths().export_dir)

    @cache
    def run_mode_of(run_id: str) -> str | None:
        try:
            return store.load_run(run_id).summary.mode
        except (RunNotFoundError, RunUnreadableError):
            return None  # the run was deleted, or its files are damaged: the mode is unknown

    return run_mode_of


def _in_chunks(lines: Iterator[str]) -> Iterator[str]:
    chunk: list[str] = []
    for line in lines:
        chunk.append(line)
        if len(chunk) == LINES_PER_CHUNK:
            yield "".join(chunk)
            chunk.clear()
    yield "".join(chunk)
