"""Crawl lifecycle routes: start, stop and status, over the app's crawl controller.

The controller (``crawlviz.crawl.crawl_controller``) holds the one current crawl, how a
stop drains and cancels, and how the last crawl ended. These routes check the request
(template, blueprint, settings, preflight), build the crawl and report its state.
"""

import asyncio
import json
import logging
from functools import partial
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ValidationError

from crawlviz.api import current_crawl
from crawlviz.api.schemas import CrawlStatusReply
from crawlviz.config import TEMPLATES_DIR, default_runtime_paths
from crawlviz.config.blueprint_file import load_blueprint_file
from crawlviz.config.blueprint_schema import Blueprint, BlueprintSchemaError, validate_blueprint
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.config.settings_store import SettingsFileError, load_runtime_config, validation_errors
from crawlviz.config.template_names import InvalidTemplateNameError, resolve_template_path
from crawlviz.contracts import SchemaVersionError, StoredFormatError
from crawlviz.crawl import (
    CrawlAlreadyRunningError,
    Crawler,
    RunnableCrawl,
    crawl_identity,
    find_preflight_problems,
)
from crawlviz.offline import build_offline_session, is_offline

logger = logging.getLogger(__name__)

router = APIRouter(tags=["run"])


def _refuse_endpoint_overrides(overrides: dict | None) -> None:
    """Per-run overrides may not redirect an LLM provider: the request carries the API key,
    so a changed URL would send the key to whoever runs that server. Saved settings
    (PUT /config, behind the session token) are the only place endpoints change."""
    providers = (overrides or {}).get("providers")
    if isinstance(providers, dict) and "endpoints" in providers:
        raise HTTPException(
            status_code=422,
            detail="Provider endpoints cannot be changed for a single run. "
            "Change them on the Configuration page, which saves them.",
        )


def _refuse_if_running() -> None:
    try:
        current_crawl.controller.refuse_if_running()
    except CrawlAlreadyRunningError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


def _read_blueprint(template_path: Path, template_name: str) -> Blueprint:
    """The validated blueprint, or a 422 that names the file and what to fix."""
    try:
        return validate_blueprint(load_blueprint_file(template_path))
    except json.JSONDecodeError as exc:
        reason = f"it is not valid JSON ({exc})"
    except OSError as exc:
        reason = f"it could not be read ({exc.strerror or exc})"
    except BlueprintSchemaError as exc:
        reason = str(exc)
    except (SchemaVersionError, StoredFormatError) as exc:
        reason = str(exc).rstrip(".")
    raise HTTPException(
        status_code=422,
        detail=f"The blueprint {template_name} cannot be used: {reason}. "
        "Fix it on the Blueprints page, then start the crawl again.",
    )


class RunRequest(BaseModel):
    templateName: str
    # Partial RuntimeConfig deep-merged over the saved settings for this run.
    overrides: dict | None = None
    seed: int | None = None


def build_crawler(template_name: str, config: RuntimeConfig, seed: int | None) -> RunnableCrawl:
    """The crawl for a run; offline mode swaps in the scripted LLM and the local fetcher."""
    if is_offline():
        session = build_offline_session(config, template_name)
        return Crawler(
            template_name,
            config=session.config,
            seed=seed,
            llm=session.llm,
            fetcher=session.fetcher,
        )
    return Crawler(template_name, config=config, seed=seed)


@router.post("/run")
async def run_crawl(body: RunRequest):
    _refuse_if_running()
    _refuse_endpoint_overrides(body.overrides)

    try:
        template_path = resolve_template_path(TEMPLATES_DIR, body.templateName)
    except InvalidTemplateNameError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if not template_path.exists():
        raise HTTPException(status_code=404, detail=f"Template '{body.templateName}' not found")

    blueprint = _read_blueprint(template_path, body.templateName)

    paths = default_runtime_paths()
    try:
        config = load_runtime_config(paths.settings_file, body.overrides)
    except ValidationError as exc:
        problems = "; ".join(f"{e['path']}: {e['message']}" for e in validation_errors(exc))
        raise HTTPException(
            status_code=422,
            detail=f"These settings are not valid: {problems}. Correct them and start again.",
        ) from exc
    except SettingsFileError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    problems_found = await asyncio.to_thread(
        find_preflight_problems,
        blueprint.scoring.params.scoring_type,
        config,
        paths.keys_file,
        is_offline(),
    )
    if problems_found:
        raise HTTPException(status_code=409, detail=" ".join(problems_found))

    _refuse_if_running()  # another request may have started a crawl while preflight ran
    current_crawl.controller.start(
        body.templateName, partial(build_crawler, body.templateName, config, body.seed)
    )
    return {"started": body.templateName}


@router.post("/stop")
async def stop_crawl() -> dict[str, bool | str]:
    result = await current_crawl.controller.stop()
    if result.graceful is None:
        return {"stopped": False, "detail": "No active crawl"}
    return {"stopped": result.stopped, "graceful": result.graceful}


@router.get("/status", response_model=CrawlStatusReply)
def crawl_status() -> dict[str, object]:
    """Whether a crawl is running and how the last one ended; the crawl's id, lifecycle state
    and status board; and, while one runs, its LLM call budget (calls used, the cap, calls
    refused) and the items waiting in each pipeline queue, so the pages can show them live."""
    controller = current_crawl.controller
    running = controller.running
    crawl = controller.crawl if running else None
    budget = getattr(crawl, "call_budget", None)
    queues = crawl.queue_depths() if hasattr(crawl, "queue_depths") else None
    last = controller.last_outcome
    crawl_id, board = crawl_identity(crawl) if running else (None, None)
    if not running and last is not None:
        crawl_id, board = last.crawl_id, last.board
    return {
        "running": running,
        "llm_calls": budget.snapshot() if budget is not None else None,
        "queues": queues,
        "last_outcome": last.state if last is not None else None,
        "last_error": (
            {"error_type": last.error_type, "message": last.message}
            if last is not None and last.state == "failed"
            else None
        ),
        "crawl_state": controller.state(),
        "crawl_id": crawl_id,
        "board": board,
    }
