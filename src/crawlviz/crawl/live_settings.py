"""Live application of the runtime settings flagged ``ui_apply: live``.

A running crawl owns its pipelines; ``apply_live`` writes the new value
onto the attribute each pipeline already reads per iteration (or, for
worker counts, calls the pipeline's ``resize``), so no queue is rebuilt.
Anything not listed in ``LIVE_BINDINGS`` is rejected rather than silently
ignored.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.config.settings_store import changed_fields, deep_merge, with_current_names
from crawlviz.contracts import SettingChange
from crawlviz.crawl.stages import STAGES

RESIZE = "@resize"

# dotted config path -> (stage key in STAGES, attribute the stage reads per iteration)
_ATTRIBUTE_BINDINGS: dict[str, tuple[str, str]] = {
    "fetch.min_delay": ("requests", "min_delay"),
    "fetch.jitter_max": ("requests", "jitter_max"),
    "fetch.backoff_max": ("requests", "max_backoff"),
    "retries.max_request_retries": ("retry", "max_request_retries"),
    "retries.max_scoring_retries": ("retry", "max_scoring_retries"),
}

# Every stage with a `pipelines.<setting>` section can be resized while it runs, so the
# worker bindings come from STAGES instead of repeating its key and setting pairs.
LIVE_BINDINGS: dict[str, tuple[str, str]] = {
    **_ATTRIBUTE_BINDINGS,
    **{
        f"pipelines.{spec.setting}.workers": (spec.key, RESIZE)
        for spec in STAGES
        if spec.setting is not None
    },
}


def live_fields() -> dict[str, str]:
    """Every dotted path the schema flags ``ui_apply: live``, with its unit."""
    out: dict[str, str] = {}

    def walk(model: type[BaseModel], prefix: str) -> None:
        for name, field in model.model_fields.items():
            path = f"{prefix}{name}"
            described = field.json_schema_extra
            extra = described if isinstance(described, dict) else {}
            if extra.get("ui_apply") == "live":
                out[path] = str(extra.get("ui_unit") or "")
            inner = field.annotation
            if isinstance(inner, type) and issubclass(inner, BaseModel):
                walk(inner, path + ".")

    walk(RuntimeConfig, "")
    return out


class LiveSettingsError(ValueError):
    pass


def _flatten(patch: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in patch.items():
        path = f"{prefix}{key}"
        if isinstance(value, dict) and not any(
            b.startswith(path + ".") or b == path for b in LIVE_BINDINGS
        ):
            out[path] = value  # a non-live dict leaf; rejected below
        elif isinstance(value, dict):
            out.update(_flatten(value, path + "."))
        else:
            out[path] = value
    return out


def _lookup(config: RuntimeConfig, path: str) -> Any:
    value: Any = config
    for part in path.split("."):
        value = getattr(value, part)
    return value


def apply_live(
    config: RuntimeConfig, pipelines: dict[str, Any], patch: dict[str, Any]
) -> RuntimeConfig:
    """Validate `patch` on top of `config`, push the live fields onto
    `pipelines`, and return the new config. Raises ``LiveSettingsError``
    for a field that cannot change mid-run and ``ValidationError`` for an
    invalid value; nothing is applied in either case."""
    patch = with_current_names(patch)
    wanted = _flatten(patch)
    for path in wanted:
        if path not in LIVE_BINDINGS:
            raise LiveSettingsError(f"{path} cannot change during a run (applies next run)")
        stage_key = LIVE_BINDINGS[path][0]
        if stage_key not in pipelines:
            # Checked before anything is applied, so a refused patch changes nothing.
            raise LiveSettingsError(
                f"{path} cannot change now: its stage ({stage_key}) is not part of this run"
            )

    new = RuntimeConfig.model_validate(deep_merge(config.model_dump(), patch))
    for path in wanted:
        pkey, attr = LIVE_BINDINGS[path]
        pipeline = pipelines[pkey]
        value = _lookup(new, path)
        if attr == RESIZE:
            pipeline.resize(value)
        else:
            setattr(pipeline, attr, value)
    return new


def live_values(config: RuntimeConfig, pipelines: dict[str, Any]) -> dict[str, Any]:
    """The settings the running crawl can take now, as nested sections with the values it
    has. A setting whose stage is not part of the run is left out."""
    values: dict[str, Any] = {}
    for path, (stage_key, _) in LIVE_BINDINGS.items():
        if stage_key not in pipelines:
            continue
        *sections, name = path.split(".")
        section = values
        for key in sections:
            section = section.setdefault(key, {})
        section[name] = _lookup(config, path)
    return values


def setting_changes(before: RuntimeConfig, after: RuntimeConfig) -> list[SettingChange]:
    """What a live change changed, for the feed and the recording."""
    units = live_fields()
    return [
        SettingChange(**change, unit=units.get(change["path"], ""))
        for change in changed_fields(before.model_dump(), after.model_dump())
    ]


class LiveSettingsApplier:
    """Applies live setting patches to the stages of one running crawl."""

    def __init__(self, stages: dict[str, Any]) -> None:
        self._stages = stages

    def apply(self, config: RuntimeConfig, patch: dict[str, Any]) -> RuntimeConfig:
        """The new config after `patch`, with its live fields pushed onto the stages."""
        return apply_live(config, self._stages, patch)
