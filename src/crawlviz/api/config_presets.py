"""Built-in and saved presets, and the goal guide's starting points."""

import itertools
import json
import logging
import re
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import ValidationError

from crawlviz.api.config_support import ConfigPatch, get_paths, validation_http_error
from crawlviz.api.schemas import (
    ApplyPresetReply,
    ImportPresetsReply,
    JsonObject,
    PresetListReply,
    PresetPreviewReply,
    RemovePresetReply,
    SavePresetReply,
)
from crawlviz.config import settings_store as store
from crawlviz.config.runtime_config import default_runtime_config
from crawlviz.contracts import (
    PRESETS_KEY,
    SchemaVersionError,
    StoredFormatError,
    dump_presets_document,
    load_presets_document,
)
from crawlviz.shared import atomic_open, file_lock

logger = logging.getLogger(__name__)

router = APIRouter(tags=["config"])

BUILTIN_PRESETS: dict[str, dict[str, Any]] = {
    "polite": {
        "fetch": {"min_delay": 2.0, "jitter_max": 0.5},
        "pipelines": {"fetch": {"workers": 2}},
    },
    "fast": {
        "fetch": {"min_delay": 0.2, "jitter_max": 0.05},
        "pipelines": {"fetch": {"workers": 8}},
    },
    "frugal": {
        "scoring_cascade": {"high_score_llm_fraction": 0.1, "low_score_sample_fraction": 0.0},
    },
}


def _num(value: float) -> str:
    """A preset number as people read it: 2 not 2.0, 0.05 not 0.050000001."""
    return f"{value:g}"


def _pct(fraction: float) -> str:
    return f"{round(fraction * 100):g} %"


def _pace(values: dict[str, Any]) -> str:
    fetch = values["fetch"]
    workers = values["pipelines"]["fetch"]["workers"]
    return (
        f"{_num(fetch['min_delay'])} s between requests "
        f"(plus up to {_num(fetch['jitter_max'])} s random) "
        f"and {workers} parallel fetches"
    )


# The built-in presets' names as people see them. The keys stay as they are (the API and the
# tests use them); the goal guide's cards use the same words, so a preset and its card match.
PRESET_LABELS: dict[str, str] = {
    "polite": "Gentler on a site",
    "fast": "Faster on a site that allows it",
    "frugal": "Cheaper",
}


def _preset_description(name: str, values: dict[str, Any]) -> str:
    """Prose generated from a preset's values, so the words cannot drift from the numbers."""
    if name == "polite":
        return f"Gentler on small sites: {_pace(values)}."
    if name == "fast":
        return f"Quicker crawl on sites that can take it: {_pace(values)}. More likely to see 429s."
    if name == "frugal":
        cascade = values["scoring_cascade"]
        base = default_runtime_config().scoring_cascade
        return (
            f"Spend less LLM budget: {_pct(cascade['high_score_llm_fraction'])} "
            f"of the high-confidence bucket goes to the model "
            f"(default {_pct(base.high_score_llm_fraction)}), and "
            f"{_pct(cascade['low_score_sample_fraction'])} of low-score links "
            f"are kept for exploration "
            f"(default {_pct(base.low_score_sample_fraction)})."
        )
    raise KeyError(name)


PRESET_DESCRIPTIONS: dict[str, str] = {
    name: _preset_description(name, values) for name, values in BUILTIN_PRESETS.items()
}

# The goal guide's three starting points. Each is a patch of settings, and its
# prose is generated from the same values, as the presets' prose is.
GOALS: dict[str, dict[str, Any]] = {
    "gentler": {
        "label": "Gentler on a site",
        "values": BUILTIN_PRESETS["polite"],
    },
    "cheaper": {
        "label": "Cheaper",
        "values": BUILTIN_PRESETS["frugal"],
    },
    "explore": {
        "label": "Explore more",
        "values": {
            "scoring_cascade": {
                "low_score_sample_fraction": 0.2,
                "default_priority_strategy": "exploration",
            },
            "priority": {"nlp_bias": 85, "llm_bias": 15},
        },
    },
}


def _goal_description(name: str, values: dict[str, Any]) -> str:
    if name == "gentler":
        return f"Waits longer between requests and fetches fewer pages at once: {_pace(values)}."
    if name == "cheaper":
        return _preset_description("frugal", values)
    if name == "explore":
        cascade = values["scoring_cascade"]
        priority = values["priority"]
        return (
            f"Keeps {_pct(cascade['low_score_sample_fraction'])} of doubtful links "
            f"for the LLM, orders the queue with the "
            f"{cascade['default_priority_strategy']} strategy, and weighs the NLP score "
            f"{_num(priority['nlp_bias'])} to the LLM's {_num(priority['llm_bias'])}."
        )
    raise KeyError(name)


def goals() -> dict[str, dict[str, Any]]:
    return {
        name: {
            "label": g["label"],
            "values": g["values"],
            "description": _goal_description(name, g["values"]),
        }
        for name, g in GOALS.items()
    }


# Saved presets can hold a person's own settings, so only the owner reads the file.
PRESETS_FILE_MODE = 0o600
PRESETS_FILE_INDENT = 2

PRESET_NAME_MAX_LENGTH = 40
_PRESET_NAME = re.compile(rf"[A-Za-z0-9][A-Za-z0-9 _.-]{{0,{PRESET_NAME_MAX_LENGTH - 1}}}")


def _presets_file() -> Path:
    return get_paths().settings_file.with_name("presets.json")


def _write_presets(presets: dict[str, dict[str, Any]]) -> None:
    with atomic_open(_presets_file(), file_mode=PRESETS_FILE_MODE) as handle:
        document = dump_presets_document(presets)
        json.dump(document, handle, indent=PRESETS_FILE_INDENT, sort_keys=True)


def _unreadable_presets_error(reason: str) -> HTTPException:
    """The 500 for a presets file that cannot be read.

    Listing nothing here would let the next save or delete overwrite the file and lose every
    saved preset, so every route that reads the file refuses until the person fixes it."""
    return HTTPException(
        status_code=500,
        detail=(
            f"The saved presets file {_presets_file()} could not be read: {reason}. "
            "Nothing was changed. Fix the file, or delete the file to start with no saved "
            "presets, then try again."
        ),
    )


def _read_presets() -> dict[str, dict[str, Any]]:
    with file_lock(_presets_file()):  # dropping a stored credential writes the file back
        return _read_and_clean_presets()


def _read_and_clean_presets() -> dict[str, dict[str, Any]]:
    try:
        data = json.loads(_presets_file().read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        logger.warning("could not read the saved presets from %s", _presets_file(), exc_info=True)
        raise _unreadable_presets_error(str(exc)) from exc
    if not isinstance(data, dict):
        logger.warning("the saved presets file %s is not a JSON object", _presets_file())
        raise _unreadable_presets_error("it is not a JSON object")
    try:
        presets = load_presets_document(data)
    except (SchemaVersionError, StoredFormatError) as exc:
        # Listing nothing here would let the next save overwrite a file this build cannot read.
        raise HTTPException(
            status_code=500, detail=f"{exc} The saved presets file is {_presets_file()}."
        ) from exc
    _clean_preset_endpoints(presets)
    return presets


def _clean_preset_endpoints(presets: dict[str, dict[str, Any]]) -> None:
    """Drop a credential a preset saved by an older build holds in an endpoint, in place, and
    write the file back so the key leaves the disk too."""
    cleaned = [
        name
        for name, values in presets.items()
        if isinstance(values, dict) and store.drop_endpoint_credentials(values)
    ]
    if not cleaned:
        return
    logger.warning(
        "Dropped the credential from a stored endpoint in preset(s) %r; keep the key in the "
        "keys store, not in the endpoint URL.",
        cleaned,
    )
    try:
        _write_presets(presets)
    except OSError:
        logger.exception("Could not rewrite the cleaned presets file; it still holds a credential.")


def _check_preset_name(name: str) -> None:
    if name in BUILTIN_PRESETS or not _PRESET_NAME.fullmatch(name):
        raise HTTPException(status_code=422, detail=f"Invalid preset name '{name}'")


@router.get("/config/presets", response_model=PresetListReply)
def list_presets() -> dict[str, Any]:
    return {
        "builtin": BUILTIN_PRESETS,
        "labels": PRESET_LABELS,
        "descriptions": PRESET_DESCRIPTIONS,
        "user": _read_presets(),
        "goals": goals(),
    }


@router.get("/config/presets/{name}/export")
def export_preset(name: str) -> JsonObject:
    """The preset alone, in the format of the saved presets file."""
    return dump_presets_document({name: _preset_values(name)})


@router.post("/config/presets/import")
def import_presets(document: JsonObject) -> ImportPresetsReply:
    """Add the presets of a file. A preset whose name is taken gets a number after its name."""
    added = _presets_in(document)
    imported = []
    with file_lock(_presets_file()):
        presets = _read_presets()
        for name, values in added.items():
            free_name = _free_name(name, {*BUILTIN_PRESETS, *presets})
            presets[free_name] = values
            imported.append(free_name)
        _write_presets(presets)
    return ImportPresetsReply(imported=imported)


def _presets_in(document: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """The presets of an uploaded file, each checked as it would be when saved by hand."""
    if not isinstance(document.get(PRESETS_KEY), dict):
        raise HTTPException(
            status_code=422,
            detail="This file holds no presets. Choose a file made with Export on a preset.",
        )
    try:
        presets = load_presets_document(document)
    except (SchemaVersionError, StoredFormatError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    for name, values in presets.items():
        if not _PRESET_NAME.fullmatch(name) or not isinstance(values, dict):
            raise HTTPException(status_code=422, detail=f"The file has no usable preset '{name}'.")
        try:
            store.load_runtime_config(None, values)
        except ValidationError as exc:
            raise validation_http_error(exc) from exc
    return presets


def _free_name(name: str, taken: set[str]) -> str:
    if name not in taken:
        return name
    for number in itertools.count(2):
        ending = f" {number}"
        numbered = name[: PRESET_NAME_MAX_LENGTH - len(ending)] + ending
        if numbered not in taken:
            return numbered
    raise AssertionError("itertools.count never ends")


@router.put("/config/presets/{name}")
def save_preset(name: str, body: ConfigPatch | None = None) -> SavePresetReply:
    _check_preset_name(name)
    values = body.values if body and body.values else store.read_stored(get_paths().settings_file)
    try:
        store.load_runtime_config(None, values)
    except ValidationError as exc:
        raise validation_http_error(exc) from exc
    with file_lock(_presets_file()):
        presets = _read_presets()
        presets[name] = values
        _write_presets(presets)
    return SavePresetReply(saved=name)


@router.delete("/config/presets/{name}")
def delete_preset(name: str) -> RemovePresetReply:
    with file_lock(_presets_file()):
        presets = _read_presets()
        if presets.pop(name, None) is None:
            raise HTTPException(status_code=404, detail="Preset not found")
        _write_presets(presets)
    return RemovePresetReply(removed=name)


def _preset_values(name: str) -> dict[str, Any]:
    values = BUILTIN_PRESETS.get(name) or _read_presets().get(name)
    if values is None:
        raise HTTPException(status_code=404, detail="Preset not found")
    return values


def _preset_http_error(name: str, exc: ValidationError) -> HTTPException:
    """The 422 for a preset that cannot be applied, with every problem naming the preset.

    A saved preset can hold a setting a later CrawlViz removed. The person did not type it
    into this request, so the bare path list would not say where it comes from. A built-in
    preset is code and never fails this way, so it keeps the plain report."""
    if name in BUILTIN_PRESETS:
        return validation_http_error(exc)
    errors = [
        {
            "path": problem["path"],
            "message": (
                f"The saved preset '{name}' cannot be used: "
                + (
                    "it has a setting that does not exist in this version of CrawlViz."
                    if problem["message"] == store.EXTRA_KEY_MESSAGE
                    else problem["message"]
                )
                + " Delete the preset and save it again from your current settings."
            ),
        }
        for problem in store.validation_errors(exc)
    ]
    return HTTPException(status_code=422, detail={"errors": errors})


@router.post("/config/presets/{name}/preview", response_model=PresetPreviewReply)
def preview_preset(name: str) -> dict[str, Any]:
    """What applying the preset would change, without saving anything."""
    values = _preset_values(name)
    try:
        current = store.load_runtime_config(get_paths().settings_file)
        after = store.load_runtime_config(get_paths().settings_file, values)
    except ValidationError as exc:
        raise _preset_http_error(name, exc) from exc
    return {"changes": store.changed_fields(current.model_dump(), after.model_dump())}


@router.post("/config/presets/{name}/apply", response_model=ApplyPresetReply)
def apply_preset(name: str) -> dict[str, Any]:
    """Merge the preset over the current settings. The reply is the new config plus `changes`."""
    values = _preset_values(name)
    try:
        current = store.load_runtime_config(get_paths().settings_file)
        after = store.save_settings(get_paths().settings_file, values)
    except ValidationError as exc:
        raise _preset_http_error(name, exc) from exc
    return {
        **after.model_dump(),
        "changes": store.changed_fields(current.model_dump(), after.model_dump()),
    }
