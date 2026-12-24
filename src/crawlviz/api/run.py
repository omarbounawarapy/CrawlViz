"""Crawl lifecycle routes: start, stop and status, over the app's crawl controller.

The controller (``crawlviz.crawl.crawl_controller``) holds the one current crawl, how a
stop drains and cancels, and how the last crawl ended. ``crawl_launcher`` checks a request
(template, blueprint, settings, preflight) and starts the crawl; these routes map its
errors to their ``detail`` replies and report the crawl's state.
"""

import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from crawlviz.api import current_crawl
from crawlviz.api.crawl_launcher import CrawlRequest, launch_crawl, prepare_crawl
from crawlviz.api.schemas import CrawlStatusReply, JsonObject, RunStartedReply, StopReply
from crawlviz.shared import CrawlvizError

logger = logging.getLogger(__name__)

router = APIRouter(tags=["run"])


class RunRequest(BaseModel):
    templateName: str
    # Partial RuntimeConfig deep-merged over the saved settings for this run.
    overrides: JsonObject | None = None
    seed: int | None = None


@router.post("/run")
async def run_crawl(body: RunRequest) -> RunStartedReply:
    """Check the request and start the crawl. Errors keep this route's ``detail`` reply."""
    controller = current_crawl.controller
    request = CrawlRequest(body.templateName, body.overrides, body.seed)
    try:
        launch_crawl(controller, await prepare_crawl(controller, request))
    except CrawlvizError as exc:
        raise HTTPException(status_code=exc.http_status, detail=exc.message) from exc
    return RunStartedReply(started=body.templateName)


@router.post("/stop", response_model_exclude_unset=True)
async def stop_crawl() -> StopReply:
    result = await current_crawl.controller.stop()
    if result.graceful is None:
        return StopReply(stopped=False, detail="No active crawl")
    return StopReply(stopped=result.stopped, graceful=result.graceful)


@router.get("/status", response_model=CrawlStatusReply)
def crawl_status() -> dict[str, object]:
    """Whether a crawl is running and how the last one ended; the crawl's id, lifecycle state
    and status board; and, while one runs, its LLM call budget (calls used, the cap, calls
    refused) and the items waiting in each pipeline queue, so the pages can show them live."""
    status = current_crawl.controller.status()
    last = status.last_outcome
    return {
        "running": status.running,
        "llm_calls": status.llm_calls,
        "queues": status.queues,
        "last_outcome": last.state if last is not None else None,
        "last_error": (
            {"error_type": last.error_type, "message": last.message}
            if last is not None and last.state == "failed"
            else None
        ),
        "crawl_state": status.state,
        "crawl_id": status.crawl_id,
        "board": status.board,
    }
