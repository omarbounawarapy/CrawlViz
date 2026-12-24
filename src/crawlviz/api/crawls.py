"""``/api/v2`` crawl routes: the crawl's status, starting a crawl and stopping it.

Each route parses the request, calls the crawl launcher or the crawl controller, and maps
the result. Errors are `CrawlvizError` subclasses, which the app's error handler turns into
the one error reply. Each ``operation_id`` is the name of the UI client function.
"""

import asyncio
from dataclasses import asdict
from http import HTTPStatus

from fastapi import APIRouter

from crawlviz.api import current_crawl
from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.crawl_launcher import CrawlRequest, launch_crawl, prepare_crawl
from crawlviz.api.crawl_rerun import (
    load_recorded_inputs,
    prepare_rerun,
    recorded_answers,
    recorded_overrides,
)
from crawlviz.api.live_settings import change_running_crawl, save_for_later_crawls
from crawlviz.api.schemas import (
    ChangeSettingsReply,
    ChangeSettingsRequest,
    CrawlFailure,
    CrawlLimitReply,
    CrawlOutcomeReply,
    ErrorReply,
    LiveSettingsReply,
    LlmCallsSnapshot,
    PageCounts,
    QueueDepth,
    RerunRequest,
    RunInputsReply,
    StartCheckReply,
    StartCheckRequest,
    StartCrawlReply,
    StartCrawlRequest,
    StatusReply,
    StopCrawlReply,
)
from crawlviz.api.start_check import check_blueprint_file, check_recorded_run
from crawlviz.config import default_runtime_paths
from crawlviz.crawl import CrawlOutcome

router = APIRouter(prefix=API_V2_PREFIX, tags=["crawls"])

ERROR_REPLIES: dict[int | str, dict[str, object]] = {
    status: {"model": ErrorReply}
    for status in (
        HTTPStatus.NOT_FOUND,
        HTTPStatus.CONFLICT,
        HTTPStatus.UNPROCESSABLE_ENTITY,
        HTTPStatus.INTERNAL_SERVER_ERROR,
    )
}


def _outcome_reply(outcome: CrawlOutcome | None) -> CrawlOutcomeReply | None:
    if outcome is None:
        return None
    failure = (
        CrawlFailure(error_type=outcome.error_type, message=outcome.message)
        if outcome.state == "failed" and outcome.error_type and outcome.message
        else None
    )
    return CrawlOutcomeReply(state=outcome.state, failure=failure)


@router.get("/status", response_model=StatusReply, operation_id="fetchStatus")
def fetch_status() -> StatusReply:
    """The crawl's state, id, status board and page counts; while it runs, its LLM call budget
    and the items waiting in each stage's queue; once it ended, how it ended."""
    status = current_crawl.controller.status()
    queues = status.queues
    return StatusReply(
        state=status.state,
        crawl_id=status.crawl_id,
        run_mode=status.run_mode,
        board=status.board,
        pages=PageCounts.model_validate(status.pages) if status.pages is not None else None,
        llm_calls=(
            LlmCallsSnapshot.model_validate(status.llm_calls)
            if status.llm_calls is not None
            else None
        ),
        queues=(
            {key: QueueDepth.model_validate(depth) for key, depth in queues.items()}
            if queues is not None
            else None
        ),
        stream_url=status.stream_url,
        outcome=_outcome_reply(status.last_outcome),
    )


@router.post(
    "/crawls",
    response_model=StartCrawlReply,
    status_code=HTTPStatus.ACCEPTED,
    operation_id="startCrawl",
    responses=ERROR_REPLIES,
)
async def start_crawl(body: StartCrawlRequest) -> StartCrawlReply:
    """Check the request and start the crawl; the reply names the new crawl."""
    controller = current_crawl.controller
    request = CrawlRequest(body.blueprint_file, body.overrides, body.seed)
    crawl_id = launch_crawl(controller, await prepare_crawl(controller, request))
    return StartCrawlReply(crawl_id=crawl_id)


@router.post(
    "/crawls/preflight",
    response_model=StartCheckReply,
    operation_id="checkCrawlStart",
    responses=ERROR_REPLIES,
)
async def check_crawl_start(body: StartCheckRequest) -> StartCheckReply:
    """The crawl's limits beside the safe defaults, and what would refuse the start."""
    paths = default_runtime_paths()
    if body.run_id is not None:
        check = await check_recorded_run(paths, body.run_id, body.overrides, body.llm_answers)
    else:
        check = await check_blueprint_file(paths, body.blueprint_file or "", body.overrides)
    return StartCheckReply(
        limits=[CrawlLimitReply(**asdict(limit)) for limit in check.limits],
        llm_call_limit=check.llm_call_limit,
        llm_token_limit=check.llm_token_limit,
        llm_cost_limit_usd=check.llm_cost_limit_usd,
        problems=check.problems,
    )


@router.get(
    "/runs/{run_id}/inputs",
    response_model=RunInputsReply,
    operation_id="fetchRunInputs",
    responses=ERROR_REPLIES,
)
def fetch_run_inputs(run_id: str) -> RunInputsReply:
    """The run's blueprint and seed, and how its settings differ from the saved ones."""
    paths = default_runtime_paths()
    inputs = load_recorded_inputs(paths, run_id)
    return RunInputsReply(
        run_id=run_id,
        blueprint=inputs.blueprint,
        overrides=recorded_overrides(paths, inputs.config),
        seed=inputs.seed,
        recorded_answers=len(recorded_answers(paths, run_id)),
    )


@router.post(
    "/runs/{run_id}/rerun",
    response_model=StartCrawlReply,
    status_code=HTTPStatus.ACCEPTED,
    operation_id="rerunCrawl",
    responses=ERROR_REPLIES,
)
async def rerun_crawl(run_id: str, body: RerunRequest | None = None) -> StartCrawlReply:
    """Start a crawl with the blueprint, settings and random seed of a recorded run."""
    controller = current_crawl.controller
    request = body if body is not None else RerunRequest()
    prepared = await prepare_rerun(controller, run_id, request.overrides, request.llm_answers)
    return StartCrawlReply(crawl_id=launch_crawl(controller, prepared))


@router.post(
    "/crawls/{crawl_id}/stop",
    response_model=StopCrawlReply,
    status_code=HTTPStatus.ACCEPTED,
    operation_id="stopCrawl",
    responses=ERROR_REPLIES,
)
async def stop_crawl(crawl_id: str) -> StopCrawlReply:
    """Begin stopping the running crawl; the status then reads stopping, then stopped.
    Async because the stop is a task on the event loop."""
    current_crawl.controller.begin_stop(crawl_id)
    return StopCrawlReply(crawl_id=crawl_id)


@router.get(
    "/crawls/{crawl_id}/settings",
    response_model=LiveSettingsReply,
    operation_id="fetchCrawlSettings",
    responses=ERROR_REPLIES,
)
def fetch_crawl_settings(crawl_id: str) -> LiveSettingsReply:
    """The settings that can be changed on the running crawl, with the values it has."""
    crawl = current_crawl.controller.running_crawl(crawl_id)
    return LiveSettingsReply(values=crawl.live_settings())


@router.patch(
    "/crawls/{crawl_id}/settings",
    response_model=ChangeSettingsReply,
    operation_id="changeCrawlSettings",
    responses=ERROR_REPLIES,
)
async def change_crawl_settings(crawl_id: str, body: ChangeSettingsRequest) -> ChangeSettingsReply:
    """Change settings of the running crawl, for this crawl only unless ``persist`` is set.
    Async because more workers are tasks on the event loop the crawl runs on."""
    changes = await change_running_crawl(current_crawl.controller, crawl_id, body.values)
    if body.persist:
        await asyncio.to_thread(save_for_later_crawls, default_runtime_paths(), body.values)
    return ChangeSettingsReply(changes=changes, persisted=body.persist)
