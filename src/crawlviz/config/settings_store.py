"""Persisted runtime settings.

Precedence, low to high: code defaults (config.py) < ``settings.json``
(edited from the UI) < per-run overrides sent with ``POST /run``.

Only the difference from the code defaults is written, so a default
changed in code still reaches every setting the user never touched.
Writes are atomic (temp file + rename).
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

from pydantic import ValidationError
from pydantic_core import PydanticCustomError

from crawlviz.config.runtime_config import RuntimeConfig, default_runtime_config
from crawlviz.contracts import (
    PIPELINES_SECTION,
    SCHEMA_VERSION_KEY,
    SchemaVersionError,
    StoredFormatError,
    dump_settings_document,
    load_settings_document,
    rename_pipeline_settings,
)
from crawlviz.shared import file_lock, sanitize_url, save_json, url_carries_credentials

logger = logging.getLogger(__name__)

# Maps whose names people choose. A patch holds such a map whole, so a name it leaves out was
# taken out. The other maps (weights, endpoints) have names the crawler knows, and one a patch
# leaves out keeps its value.
FREE_MAPS = frozenset({"extra_headers"})


def deep_merge(base: dict[str, Any], over: dict[str, Any]) -> dict[str, Any]:
    """Recursive dict merge; non-dict values and `FREE_MAPS` in `over` replace `base`."""
    out = dict(base)
    for key, value in over.items():
        if key not in FREE_MAPS and isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = deep_merge(out[key], value)
        else:
            out[key] = value
    return out


def _refused_document(
    exc: Exception, location: tuple[str, ...], given: object, error_type: str
) -> ValidationError:
    """``exc`` as the ``ValidationError`` the routes already report, at ``location``."""
    return ValidationError.from_exception_data(
        RuntimeConfig.__name__,
        [
            {
                "type": PydanticCustomError(error_type, str(exc)),
                "loc": location,
                "input": given,
            }
        ],
    )


def with_current_names(patch: dict[str, Any]) -> dict[str, Any]:
    """``patch`` with its ``pipelines`` sections under their current keys.

    A patch from an older client, preset or file names the stages ``requests``, ``scoring``
    and so on. Merged onto the defaults as written it would sit beside the new key, so it
    is renamed first. Raises ``ValidationError`` for one section given under both names."""
    try:
        return rename_pipeline_settings(patch)
    except StoredFormatError as exc:
        raise _refused_document(
            exc, (PIPELINES_SECTION,), patch[PIPELINES_SECTION], "setting_given_twice"
        ) from exc


def load_uploaded_settings(uploaded: dict[str, Any]) -> dict[str, Any]:
    """The settings patch in an uploaded ``settings.json`` copy, at the current version.

    An upload goes through the same loader as the stored file, so a file with
    ``schema_version`` or the old pipeline section names is read, not refused as unknown
    keys. Raises ``ValidationError`` (so the routes report it like the other problems) for
    a version this build cannot read or a section given under both names."""
    try:
        return load_settings_document(uploaded)
    except SchemaVersionError as exc:
        raise _refused_document(
            exc, (SCHEMA_VERSION_KEY,), uploaded.get(SCHEMA_VERSION_KEY), "unreadable_version"
        ) from exc
    except StoredFormatError as exc:
        raise _refused_document(
            exc, (PIPELINES_SECTION,), uploaded.get(PIPELINES_SECTION), "setting_given_twice"
        ) from exc


def diff(base: dict[str, Any], new: dict[str, Any]) -> dict[str, Any]:
    """The entries of `new` that differ from `base` (nested)."""
    out: dict[str, Any] = {}
    for key, value in new.items():
        if (
            isinstance(value, dict)
            and isinstance(base.get(key), dict)
            and key not in FREE_MAPS
            and not key.endswith("_weights")
            and key not in ("strategy_contexts", "endpoints")
        ):
            sub = diff(base[key], value)
            if sub:
                out[key] = sub
        elif base.get(key) != value:
            out[key] = value
    return out


def changed_fields(
    old: dict[str, Any], new: dict[str, Any], _prefix: str = ""
) -> list[dict[str, Any]]:
    """Every leaf that differs between two configs, as ``{"path", "old", "new"}`` in key order.

    Paths are dotted (``fetch.min_delay``). Lists and scalars are leaves; a key present on
    one side only reports ``None`` for the missing value."""
    changes: list[dict[str, Any]] = []
    for key in [*old, *(k for k in new if k not in old)]:
        path = f"{_prefix}{key}"
        before, after = old.get(key), new.get(key)
        if isinstance(before, dict) and isinstance(after, dict):
            changes.extend(changed_fields(before, after, f"{path}."))
        elif before != after:
            changes.append({"path": path, "old": before, "new": after})
    return changes


class SettingsFileError(Exception):
    """The stored settings file exists but cannot be read as a settings object."""


EXTRA_KEY_MESSAGE = "This setting does not exist. Check its spelling, or remove it."


def validation_errors(exc: ValidationError) -> list[dict[str, Any]]:
    """The problems of a failed config validation as ``{"path", "message"}``, where the
    path is the dotted key (``pipelines.fetchh``)."""
    return [
        {
            "path": ".".join(str(part) for part in problem["loc"]),
            "message": EXTRA_KEY_MESSAGE
            if problem["type"] == "extra_forbidden"
            else problem["msg"],
        }
        for problem in exc.errors(include_input=False, include_url=False)
    ]


def drop_endpoint_credentials(stored: dict[str, Any]) -> list[str]:
    """Strip user info and credential-like queries from each stored provider endpoint, in
    place. Returns the names of the providers that were changed. Used for the settings file
    and for each saved preset."""
    providers = stored.get("providers")
    endpoints = providers.get("endpoints") if isinstance(providers, dict) else None
    if not isinstance(endpoints, dict):
        return []
    cleaned: list[str] = []
    for name, url in endpoints.items():
        if isinstance(url, str) and url_carries_credentials(url):
            endpoints[name] = sanitize_url(url)
            cleaned.append(str(name))
    return cleaned


def read_stored(path: Path) -> dict[str, Any]:
    """The raw stored overrides: ``{}`` when no file exists yet.

    Raises ``SettingsFileError`` when the file exists but is unreadable or is not a
    JSON object, so a damaged file is never mistaken for "no settings".
    """
    path = Path(path)
    with file_lock(path):  # dropping a stored credential writes the file back
        return _read_and_clean(path)


def _read_and_clean(path: Path) -> dict[str, Any]:
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {}
    except OSError as exc:
        raise SettingsFileError(
            f"The settings file {path} could not be read ({exc.strerror or exc}). "
            "Check its permissions, or reset the settings from the Config page."
        ) from exc
    try:
        data = json.loads(text)
    except ValueError as exc:
        raise SettingsFileError(
            f"The settings file {path} is not valid JSON ({exc}). "
            "Fix it by hand, or reset the settings from the Config page, "
            "which replaces it with the defaults."
        ) from exc
    if not isinstance(data, dict):
        raise SettingsFileError(
            f"The settings file {path} must hold a JSON object but holds "
            f"{type(data).__name__}. Fix it by hand, or reset the settings "
            "from the Config page, which replaces it with the defaults."
        )
    try:
        stored = load_settings_document(data)
    except (SchemaVersionError, StoredFormatError) as exc:
        raise SettingsFileError(
            f"{exc} The file is {path}. To start over instead, reset the settings from "
            "the Config page, which replaces it with the defaults."
        ) from exc
    cleaned = drop_endpoint_credentials(stored)
    if cleaned:
        logger.warning(
            "Dropped the credential from the stored endpoint of provider(s) %r; "
            "keep the key in the keys store, not in the endpoint URL.",
            cleaned,
        )
        try:
            _write(path, stored)
        except OSError:
            logger.exception(
                "Could not rewrite the cleaned settings file; it still holds a credential."
            )
    return stored


def _write(path: Path, data: dict[str, Any]) -> None:
    save_json(path, dump_settings_document(data), sort_keys=True)


def _validate(
    merged: dict[str, Any], settings_file: Path | None, stored: dict[str, Any]
) -> RuntimeConfig:
    """``merged`` as a ``RuntimeConfig``.

    A failure caused by the stored settings alone is a ``SettingsFileError`` that names
    the file and the entries, because the person cannot fix it from the request that
    hit it; a failure from the new values stays a ``ValidationError``."""
    try:
        return RuntimeConfig.model_validate(merged)
    except ValidationError:
        if settings_file is not None and stored:
            _raise_if_stored_settings_invalid(settings_file, stored)
        raise


def _raise_if_stored_settings_invalid(settings_file: Path, stored: dict[str, Any]) -> None:
    try:
        RuntimeConfig.model_validate(deep_merge(default_runtime_config().model_dump(), stored))
    except ValidationError as stored_error:
        problems = "; ".join(
            f"{found['path']}: {found['message']}" for found in validation_errors(stored_error)
        )
        raise SettingsFileError(
            f"The settings file {settings_file} holds settings that are not valid ({problems}). "
            "Fix or remove those entries by hand, or reset the settings from the Config page, "
            "which replaces the file with the defaults."
        ) from stored_error


def load_runtime_config(
    settings_file: Path | None = None, overrides: dict[str, Any] | None = None
) -> RuntimeConfig:
    """Defaults + stored settings + `overrides`, validated.

    Raises ``SettingsFileError`` when the stored settings are not valid and
    ``pydantic.ValidationError`` when the `overrides` are."""
    merged = default_runtime_config().model_dump()
    stored = read_stored(settings_file) if settings_file is not None else {}
    merged = deep_merge(merged, stored)
    if overrides:
        merged = deep_merge(merged, with_current_names(overrides))
    return _validate(merged, settings_file, stored)


def save_settings(settings_file: Path, patch: dict[str, Any]) -> RuntimeConfig:
    """Merge `patch` into the stored settings and persist the difference
    from the defaults. Returns the new effective config; raises
    ``ValidationError`` (and writes nothing) when the patch is invalid and
    ``SettingsFileError`` when the stored settings already were."""
    defaults = default_runtime_config().model_dump()
    with file_lock(settings_file):
        stored = read_stored(settings_file)
        merged = deep_merge(deep_merge(defaults, stored), with_current_names(patch))
        cfg = _validate(merged, settings_file, stored)
        _write(settings_file, diff(defaults, cfg.model_dump()))
    return cfg


def replace_settings(settings_file: Path, full: dict[str, Any]) -> RuntimeConfig:
    """Replace the stored settings with `full` (a complete config)."""
    defaults = default_runtime_config().model_dump()
    cfg = RuntimeConfig.model_validate(deep_merge(defaults, with_current_names(full)))
    with file_lock(settings_file):
        _write(settings_file, diff(defaults, cfg.model_dump()))
    return cfg


def reset_settings(settings_file: Path, section: str | None = None) -> RuntimeConfig:
    """Drop one section's stored values, or all of them."""
    with file_lock(settings_file):
        if section is None:
            stored = {}  # a full reset never reads the file, so it also repairs a damaged one
        else:
            stored = read_stored(settings_file)
            stored.pop(section, None)
        _write(settings_file, stored)
    return load_runtime_config(settings_file)
