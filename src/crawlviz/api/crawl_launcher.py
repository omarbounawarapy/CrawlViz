"""Checking a crawl request and starting the crawl, for every version of the run routes.

A request names a blueprint file, optional per-run settings overrides and a random seed.
`prepare_crawl` checks it in the order a person would fix it (no crawl running, the
overrides, the file name, the file, the blueprint, the settings, then the preflight checks)
and raises a `CrawlvizError` with a code and a plain-words message for the first problem.
`launch_crawl` starts it on the controller and returns the new crawl's id.

Nothing here imports FastAPI: the routers map the errors to their reply shape.
"""

import asyncio
import json
from dataclasses import dataclass
from functools import partial
from http import HTTPStatus
from pathlib import Path
from typing import Any, TypedDict

from pydantic import ValidationError

from crawlviz.config import TEMPLATES_DIR, RuntimePaths, default_runtime_paths
from crawlviz.config.blueprint_file import load_blueprint_file
from crawlviz.config.blueprint_schema import Blueprint, BlueprintSchemaError, validate_blueprint
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.config.settings_store import SettingsFileError, load_runtime_config, validation_errors
from crawlviz.config.template_names import InvalidTemplateNameError, resolve_template_path
from crawlviz.contracts import SchemaVersionError, StoredFormatError
from crawlviz.crawl import (
    ASK_MODEL,
    RECORDED_ONLY,
    CrawlController,
    Crawler,
    LlmAnswers,
    ModelChoice,
    RunMode,
    RunModeInfo,
    RunnableCrawl,
    find_preflight_problems,
    new_crawl_id,
    resolve_run_mode,
)
from crawlviz.llm import AnswerReplay
from crawlviz.nlp import has_saved_space
from crawlviz.offline import build_offline_session, is_offline
from crawlviz.shared import CrawlvizError, ErrorCode


class EndpointOverrideRefusedError(CrawlvizError):
    code = ErrorCode.ENDPOINT_OVERRIDE_REFUSED
    http_status = HTTPStatus.UNPROCESSABLE_ENTITY


class InvalidBlueprintNameError(CrawlvizError):
    code = ErrorCode.INVALID_BLUEPRINT_NAME
    http_status = HTTPStatus.UNPROCESSABLE_ENTITY


class BlueprintNotFoundError(CrawlvizError):
    code = ErrorCode.BLUEPRINT_NOT_FOUND
    http_status = HTTPStatus.NOT_FOUND


class BlueprintUnusableError(CrawlvizError):
    code = ErrorCode.BLUEPRINT_UNUSABLE
    http_status = HTTPStatus.UNPROCESSABLE_ENTITY


class SettingsInvalidError(CrawlvizError):
    code = ErrorCode.SETTINGS_INVALID
    http_status = HTTPStatus.UNPROCESSABLE_ENTITY


class SettingsFileUnreadableError(CrawlvizError):
    code = ErrorCode.SETTINGS_FILE_UNREADABLE
    http_status = HTTPStatus.INTERNAL_SERVER_ERROR


class PreflightFailedError(CrawlvizError):
    code = ErrorCode.PREFLIGHT_FAILED
    http_status = HTTPStatus.CONFLICT


@dataclass(frozen=True)
class CrawlRequest:
    template_name: str
    # Any: a partial RuntimeConfig as JSON, deep-merged over the saved settings for this run.
    overrides: dict[str, Any] | None = None
    seed: int | None = None


@dataclass(frozen=True)
class PreparedCrawl:
    """A request that passed every check, with the settings the crawl will run with."""

    template_name: str
    config: RuntimeConfig
    seed: int | None
    run_mode: RunModeInfo
    # Set when a recorded run is repeated: its blueprint, whatever the file holds now, and its id.
    blueprint: dict[str, Any] | None = None  # Any: a blueprint is JSON
    rerun_of: str | None = None
    # The recorded answers it scores with; None asks the model.
    answer_replay: AnswerReplay | None = None


class _CrawlOrigin(TypedDict):
    """What offline and live crawls are given alike."""

    seed: int | None
    crawl_id: str
    run_mode: RunMode
    blueprint: dict[str, Any] | None
    rerun_of: str | None


def build_crawler(prepared: PreparedCrawl, crawl_id: str) -> RunnableCrawl:
    """The crawl for a run; offline mode swaps in the scripted LLM and the local fetcher."""
    name, config = prepared.template_name, prepared.config
    recorded: _CrawlOrigin = {
        "seed": prepared.seed,
        "crawl_id": crawl_id,
        "run_mode": prepared.run_mode.mode,
        "blueprint": prepared.blueprint,
        "rerun_of": prepared.rerun_of,
    }
    if prepared.run_mode.mode == "offline":
        session = build_offline_session(
            config, name, run_dir=default_runtime_paths().export_dir / crawl_id
        )
        return Crawler(
            name, config=session.config, llm=session.llm, fetcher=session.fetcher, **recorded
        )
    return Crawler(name, config=config, answer_replay=prepared.answer_replay, **recorded)


def refuse_endpoint_overrides(overrides: dict[str, Any] | None) -> None:
    """Per-run overrides may not redirect an LLM provider: the request carries the API key,
    so a changed URL would send the key to whoever runs that server. Saved settings
    (PUT /config, behind the session token) are the only place endpoints change."""
    providers = (overrides or {}).get("providers")
    if isinstance(providers, dict) and "endpoints" in providers:
        raise EndpointOverrideRefusedError(
            "Provider endpoints cannot be changed for a single run. "
            "Change them on the Configuration page, which saves them.",
            field="providers.endpoints",
        )


def read_blueprint(template_path: Path, template_name: str) -> Blueprint:
    """The validated blueprint, or an error that names the file and what to fix."""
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
    raise BlueprintUnusableError(
        f"The blueprint {template_name} cannot be used: {reason}. "
        "Fix it on the Blueprints page, then start the crawl again.",
        params={"blueprint": template_name},
    )


def template_path_of(template_name: str) -> Path:
    try:
        template_path = resolve_template_path(TEMPLATES_DIR, template_name)
    except InvalidTemplateNameError as exc:
        raise InvalidBlueprintNameError(str(exc), params={"blueprint": template_name}) from exc
    if not template_path.exists():
        raise BlueprintNotFoundError(
            f"Template '{template_name}' not found", params={"blueprint": template_name}
        )
    return template_path


def load_run_settings(paths: RuntimePaths, overrides: dict[str, Any] | None) -> RuntimeConfig:
    """The saved settings with this run's overrides merged in.

    Raises:
        SettingsInvalidError: If the result is not valid settings.
        SettingsFileUnreadableError: If the saved settings file cannot be read.
    """
    try:
        return load_runtime_config(paths.settings_file, overrides)
    except ValidationError as exc:
        problems = "; ".join(f"{e['path']}: {e['message']}" for e in validation_errors(exc))
        raise SettingsInvalidError(
            f"These settings are not valid: {problems}. Correct them and start again."
        ) from exc
    except SettingsFileError as exc:
        raise SettingsFileUnreadableError(str(exc)) from exc


async def prepare_crawl(controller: CrawlController, request: CrawlRequest) -> PreparedCrawl:
    """Check the request and return what the crawl runs with.

    Raises:
        CrawlvizError: A subclass naming the first problem found.
    """
    controller.refuse_if_running()
    refuse_endpoint_overrides(request.overrides)
    blueprint = read_blueprint(template_path_of(request.template_name), request.template_name)
    paths = default_runtime_paths()
    config = load_run_settings(paths, request.overrides)
    run_mode = await check_start(blueprint, config, paths)
    return PreparedCrawl(request.template_name, config, request.seed, run_mode)


async def check_start(
    blueprint: Blueprint,
    config: RuntimeConfig,
    paths: RuntimePaths,
    llm_answers: LlmAnswers = ASK_MODEL,
) -> RunModeInfo:
    """How the crawl will run.

    Raises:
        PreflightFailedError: If a key is missing or the live graph's port is taken.
    """
    run_mode, problems = await find_start_problems(blueprint, config, paths, llm_answers)
    if problems:
        raise PreflightFailedError(" ".join(problems))
    return run_mode


async def find_start_problems(
    blueprint: Blueprint,
    config: RuntimeConfig,
    paths: RuntimePaths,
    llm_answers: LlmAnswers = ASK_MODEL,
) -> tuple[RunModeInfo, list[str]]:
    """How the crawl will run, and every reason it cannot start now, in plain words."""
    scoring = blueprint.scoring.params
    run_mode = resolve_run_mode(
        offline=is_offline(),
        provider=scoring.scoring_type,
        model=scoring.model_information,
        replays_answers=llm_answers != ASK_MODEL,
    )
    expansion = blueprint.expansion
    topic_is_known = await asyncio.to_thread(
        has_saved_space, paths.space_store_dir, blueprint.blueprint_id, config.embeddings.model_name
    )
    problems = await asyncio.to_thread(
        find_preflight_problems,
        ModelChoice(scoring.scoring_type, scoring.model_information),
        None if topic_is_known else ModelChoice(expansion.llm_type, expansion.llm_model),
        config,
        paths,
        run_mode.mode == "offline" or llm_answers == RECORDED_ONLY,
    )
    return run_mode, problems


def launch_crawl(controller: CrawlController, prepared: PreparedCrawl) -> str:
    """Start the prepared crawl and return its id.

    Raises:
        CrawlAlreadyRunningError: If another request started a crawl while this one was
            being checked.
    """
    crawl_id = new_crawl_id(prepared.template_name)
    build = partial(build_crawler, prepared, crawl_id)
    controller.start(prepared.template_name, build, crawl_id=crawl_id)
    return crawl_id
