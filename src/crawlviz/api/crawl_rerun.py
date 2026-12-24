"""Starting a recorded run again with the blueprint, the settings and the seed it had.

Three values come from the settings saved now, not from the recording: those the manifest
holds without their secret, the port of the live graph, and the provider addresses. A request
carries the API key, so an address read from a run folder could send the key to a stranger.
"""

import asyncio
from dataclasses import dataclass
from http import HTTPStatus
from typing import Any

from pydantic import ValidationError

from crawlviz.api.crawl_launcher import (
    BlueprintUnusableError,
    PreparedCrawl,
    SettingsInvalidError,
    check_start,
    load_run_settings,
    refuse_endpoint_overrides,
)
from crawlviz.config import RuntimePaths, default_runtime_paths
from crawlviz.config.blueprint_schema import Blueprint, BlueprintSchemaError, validate_blueprint
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.config.settings_store import diff as settings_difference
from crawlviz.config.settings_store import load_runtime_config, validation_errors
from crawlviz.contracts import RUN_MODE_KEY, StoredFormatError
from crawlviz.crawl import (
    ASK_MODEL,
    RECORDED_ONLY,
    CrawlController,
    LlmAnswers,
    template_file_of,
)
from crawlviz.llm import AnswerReplay, RecordedAnswers
from crawlviz.offline import is_offline
from crawlviz.runs import RunStore
from crawlviz.shared import REDACTED, CrawlvizError, ErrorCode

JsonObject = dict[str, Any]  # Any: a manifest is JSON whose parts have schemas of their own


class RunNotRepeatableError(CrawlvizError):
    code = ErrorCode.RUN_NOT_REPEATABLE
    http_status = HTTPStatus.CONFLICT


@dataclass(frozen=True)
class RecordedInputs:
    """What a recorded run was started with, checked against this version of CrawlViz."""

    blueprint: JsonObject
    checked_blueprint: Blueprint
    config: RuntimeConfig
    seed: int | None


def load_recorded_inputs(paths: RuntimePaths, run_id: str) -> RecordedInputs:
    """The blueprint, settings and seed of a run that can be repeated here.

    Raises:
        CrawlvizError: A subclass naming the first reason it cannot.
    """
    manifest = RunStore(paths.export_dir).load_run(run_id).manifest or {}
    recorded, blueprint = manifest.get("runtime_config"), manifest.get("blueprint")
    if not isinstance(recorded, dict) or not isinstance(blueprint, dict):
        raise RunNotRepeatableError(
            "This run did not record its blueprint and settings, so it cannot be run again. "
            "Start a new crawl on the Run page.",
            params={"run_id": run_id},
        )
    _refuse_other_mode(run_id, manifest.get(RUN_MODE_KEY))
    checked = _recorded_blueprint(run_id, blueprint)
    return RecordedInputs(
        blueprint, checked, _recorded_settings(paths, recorded), manifest.get("seed")
    )


def recorded_overrides(paths: RuntimePaths, config: RuntimeConfig) -> JsonObject:
    """What has to be overridden for a crawl to run with ``config`` and not the saved settings.
    Headers are left out: they can hold a credential, and the saved ones are used anyway."""
    saved = load_run_settings(paths, None).model_dump(mode="json")
    changes = settings_difference(saved, config.model_dump(mode="json"))
    fetch = changes.get("fetch", {})
    fetch.pop("extra_headers", None)
    if not fetch:
        changes.pop("fetch", None)
    return changes


async def prepare_rerun(
    controller: CrawlController,
    run_id: str,
    overrides: JsonObject | None = None,
    llm_answers: LlmAnswers = ASK_MODEL,
) -> PreparedCrawl:
    """Check that the run can be repeated here, and return what the new crawl runs with. With
    ``overrides`` it runs with the saved settings and these, not with the recorded settings.

    Raises:
        CrawlvizError: A subclass naming the first problem found.
    """
    controller.refuse_if_running()
    paths = default_runtime_paths()
    inputs = load_recorded_inputs(paths, run_id)
    config = inputs.config
    if overrides is not None:
        refuse_endpoint_overrides(overrides)
        config = load_run_settings(paths, overrides)
    replay = await asyncio.to_thread(load_answer_replay, paths, run_id, llm_answers)
    return PreparedCrawl(
        template_file_of(run_id),
        config,
        inputs.seed,
        await check_start(inputs.checked_blueprint, config, paths, llm_answers),
        blueprint=inputs.blueprint,
        rerun_of=run_id,
        answer_replay=replay,
    )


def load_answer_replay(
    paths: RuntimePaths, run_id: str, llm_answers: LlmAnswers
) -> AnswerReplay | None:
    """The recorded answers the crawl scores with, or None when it asks the model.

    Raises:
        RunNotRepeatableError: If the run holds none, or the backend is offline.
    """
    if llm_answers == ASK_MODEL:
        return None
    if is_offline():
        raise RunNotRepeatableError(
            "The offline demo calls no model, so there are no answers to reuse. "
            "Run it again without that choice.",
            params={"run_id": run_id},
        )
    answers = recorded_answers(paths, run_id)
    if not answers:
        raise RunNotRepeatableError(
            "This run recorded no LLM answers, so there are none to reuse. "
            "Run it again and ask the model.",
            params={"run_id": run_id},
        )
    return AnswerReplay(answers, ask_model_when_missing=llm_answers != RECORDED_ONLY)


def recorded_answers(paths: RuntimePaths, run_id: str) -> RecordedAnswers:
    return RecordedAnswers(RunStore(paths.export_dir).llm_calls(run_id))


def _refuse_other_mode(run_id: str, mode: str | None) -> None:
    """An offline run has made-up scores and a live run real ones; neither repeats the other."""
    if mode == "offline" and not is_offline():
        reason = (
            "This run was an offline demo with made-up scores. To run it again, "
            "start the backend with CRAWLVIZ_OFFLINE=1."
        )
    elif mode in ("live", "cached") and is_offline():
        reason = (
            "This run crawled real sites with a real model, but the backend is offline and "
            "would make the scores up. To run it again, start the backend without "
            "CRAWLVIZ_OFFLINE."
        )
    else:
        return
    raise RunNotRepeatableError(reason, params={"run_id": run_id})


def _recorded_blueprint(run_id: str, blueprint: JsonObject) -> Blueprint:
    if _holds_redacted(blueprint):
        raise RunNotRepeatableError(
            "A part of this run's blueprint was left out of the recording because it looked "
            "like a secret, so the run cannot be repeated. Start a new crawl on the Run page.",
            params={"run_id": run_id},
        )
    try:
        return validate_blueprint(blueprint)
    except BlueprintSchemaError as exc:
        raise BlueprintUnusableError(
            f"The recorded blueprint does not fit this version of CrawlViz: {exc}. "
            "Start a new crawl on the Run page.",
            params={"run_id": run_id},
        ) from exc


def _recorded_settings(paths: RuntimePaths, recorded: JsonObject) -> RuntimeConfig:
    saved = load_run_settings(paths, None).model_dump()
    settings = _with_saved_secrets(recorded, saved)
    settings["providers"] = {**settings.get("providers", {}), "endpoints": _endpoints(saved)}
    settings["observability"] = {
        **settings.get("observability", {}),
        "ui_port": saved["observability"]["ui_port"],
    }
    if is_offline():  # the offline mode chose the recorded one, and will again
        settings["embeddings"] = {
            **settings.get("embeddings", {}),
            "backend": saved["embeddings"]["backend"],
        }
    try:
        return load_runtime_config(None, settings)
    except ValidationError as exc:
        problems = "; ".join(f"{e['path']}: {e['message']}" for e in validation_errors(exc))
    except StoredFormatError as exc:
        problems = str(exc)
    raise SettingsInvalidError(
        f"The recorded settings do not fit this version of CrawlViz: {problems}. "
        "Start a new crawl on the Run page."
    )


def _endpoints(saved: JsonObject) -> JsonObject:
    endpoints: JsonObject = saved["providers"]["endpoints"]
    return endpoints


def _with_saved_secrets(recorded: JsonObject, saved: JsonObject) -> JsonObject:
    """The recorded settings with each redacted value read from the saved ones; a redacted
    value that is no longer saved is left out."""
    merged: JsonObject = {}
    for name, value in recorded.items():
        now = saved.get(name)
        if isinstance(value, dict):
            merged[name] = _with_saved_secrets(value, now if isinstance(now, dict) else {})
        elif value != REDACTED:
            merged[name] = value
        elif now is not None:
            merged[name] = now
    return merged


def _holds_redacted(value: object) -> bool:
    if isinstance(value, dict):
        return any(map(_holds_redacted, value.values()))
    if isinstance(value, list):
        return any(map(_holds_redacted, value))
    return value == REDACTED
