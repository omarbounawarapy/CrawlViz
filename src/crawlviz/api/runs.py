"""``/api/v2/runs``: the recorded crawls. List them, open one, delete one and undo that.

The routes are plain functions, so FastAPI runs them on worker threads: they read files.
"""

from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse

from crawlviz.api import current_crawl
from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.schemas import DeleteRunReply, ErrorReply
from crawlviz.config import default_runtime_paths
from crawlviz.runs import (
    RunComparison,
    RunDetail,
    RunPage,
    RunStore,
    RunSummary,
    ScoreExplanation,
    SkippedLinks,
)

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 200
NDJSON_MEDIA_TYPE = "application/x-ndjson"

router = APIRouter(prefix=f"{API_V2_PREFIX}/runs", tags=["runs"])

ERROR_REPLIES: dict[int | str, dict[str, object]] = {
    status: {"model": ErrorReply} for status in (HTTPStatus.NOT_FOUND, HTTPStatus.CONFLICT)
}


def _store() -> RunStore:
    status = current_crawl.controller.status()
    recording = status.state in ("starting", "running", "stopping")
    return RunStore(
        default_runtime_paths().export_dir, recording_id=status.crawl_id if recording else None
    )


@router.get("", response_model=RunPage, operation_id="fetchRuns")
def fetch_runs(
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> RunPage:
    """The recorded runs, newest first."""
    return _store().list_runs(limit=limit, offset=offset)


@router.get("/{run_id}", response_model=RunDetail, operation_id="fetchRun", responses=ERROR_REPLIES)
def fetch_run(run_id: str) -> RunDetail:
    """One run and the blueprint, settings and versions it was started with."""
    return _store().load_run(run_id)


@router.get(
    "/{run_id}/events",
    response_class=StreamingResponse,
    operation_id="fetchRunEvents",
    responses={
        **ERROR_REPLIES,
        HTTPStatus.OK.value: {"content": {NDJSON_MEDIA_TYPE: {}}},
    },
)
def fetch_run_events(run_id: str) -> StreamingResponse:
    """Every message the run sent to the UI, one JSON object a line."""
    return StreamingResponse(_store().stream_events(run_id), media_type=NDJSON_MEDIA_TYPE)


@router.get(
    "/{run_id}/compare/{other_id}",
    response_model=RunComparison,
    operation_id="compareRuns",
    responses=ERROR_REPLIES,
)
def compare_runs(run_id: str, other_id: str) -> RunComparison:
    """How two runs differ in what they were started with and in the pages they reached."""
    return _store().compare(run_id, other_id)


@router.get(
    "/{run_id}/nodes/{node_id}/explanation",
    response_model=ScoreExplanation,
    operation_id="fetchScoreExplanation",
    responses=ERROR_REPLIES,
)
def fetch_score_explanation(run_id: str, node_id: str) -> ScoreExplanation:
    """What decided the score of one page, with the LLM's prompt and reply."""
    return _store().explain_score(run_id, node_id)


@router.get(
    "/{run_id}/nodes/{node_id}/skipped-links",
    response_model=SkippedLinks,
    operation_id="fetchSkippedLinks",
    responses=ERROR_REPLIES,
)
def fetch_skipped_links(run_id: str, node_id: str) -> SkippedLinks:
    """The links of one page that were not followed, each with its reason."""
    return _store().skipped_links(run_id, node_id)


@router.delete(
    "/{run_id}", response_model=DeleteRunReply, operation_id="deleteRun", responses=ERROR_REPLIES
)
def delete_run(run_id: str) -> DeleteRunReply:
    """Move the run to the trash. It can be restored until the time in the reply."""
    return DeleteRunReply(run_id=run_id, restorable_until=_store().delete_run(run_id))


@router.post(
    "/{run_id}/restore",
    response_model=RunSummary,
    operation_id="restoreRun",
    responses=ERROR_REPLIES,
)
def restore_run(run_id: str) -> RunSummary:
    """Bring a deleted run back."""
    return _store().restore_run(run_id)
