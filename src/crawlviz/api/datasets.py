"""``/api/v2/datasets``: what the crawls extracted. List it, page through it, export it.

The routes are plain functions, so FastAPI runs them on worker threads: they read files.
"""

from collections.abc import Iterator
from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict

from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.dataset_export import export_lines
from crawlviz.api.schemas import ErrorReply
from crawlviz.config import default_runtime_paths
from crawlviz.storage import Dataset, Datasets, ExportFormat, RecordPage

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
    lines = export_lines(default_runtime_paths(), dataset_id, run_id, export_format)
    return StreamingResponse(_in_chunks(lines), media_type=MEDIA_TYPES[export_format])


def _in_chunks(lines: Iterator[str]) -> Iterator[str]:
    chunk: list[str] = []
    for line in lines:
        chunk.append(line)
        if len(chunk) == LINES_PER_CHUNK:
            yield "".join(chunk)
            chunk.clear()
    yield "".join(chunk)
