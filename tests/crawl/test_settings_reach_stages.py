"""Every setting of a stage has to arrive there: one that is forgotten on the way would show in
the configuration page and in a run's manifest while the crawl uses another value."""

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from crawlviz.config.runtime_config import RuntimeConfig, default_runtime_config
from crawlviz.crawl import build_stages
from tests.crawl.test_stages import inputs

# Read outside the stages: by the page fetcher, or through a value the caller passes in.
READ_ELSEWHERE = {
    "fetch.http_total_timeout",
    "fetch.http_connect_timeout",
    "fetch.max_response_bytes",
    "pipelines.fetch.workers",
    "pipelines.score.workers",
}
SECTIONS = ("fetch", "retries", "scoring_cascade", "pipelines", "priority", "export")
PLAIN = (bool, int, float, str, type(None))
# When a stage was built, which differs between any two builds.
BUILD_TIMES = {"stopping.start_time", "stopping.last_activity_time"}


def _numbers(section: Any, path: str) -> Iterator[str]:
    """The paths of the numeric settings in a section and in the sections inside it."""
    for name in type(section).model_fields:
        value, here = getattr(section, name), f"{path}.{name}"
        if hasattr(type(value), "model_fields"):
            yield from _numbers(value, here)
        elif name in ("max_queue_size", "llm_batch_size") or (
            isinstance(value, int | float) and not isinstance(value, bool)
        ):
            yield here


def _paths() -> list[str]:
    config = default_runtime_config()
    found = [path for name in SECTIONS for path in _numbers(getattr(config, name), name)]
    return sorted({*found, "nlp.link_context_length", "run.stop_check_interval"} - READ_ELSEWHERE)


def _changed(path: str) -> RuntimeConfig:
    config = default_runtime_config()
    *sections, name = path.split(".")
    owner: Any = config
    for section in sections:
        owner = getattr(owner, section)
    value = getattr(owner, name)
    setattr(owner, name, 7 if value is None else value + type(value)(1))
    return config


def _held(folder: Path, config: RuntimeConfig) -> dict[str, Any]:
    """The plain values each stage, its queue and its robots.txt rules hold once built."""
    held: dict[str, Any] = {}
    for key, stage in build_stages(inputs(folder, config)).items():
        parts = {f"{key}.{part}": getattr(stage, part, None) for part in ("queue", "robots")}
        owners = {key: stage, **parts}
        for owner_name, owner in owners.items():
            for name, value in getattr(owner, "__dict__", {}).items():
                if isinstance(value, PLAIN):
                    held[f"{owner_name}.{name}"] = value
    return {name: value for name, value in held.items() if name not in BUILD_TIMES}


def test_two_builds_from_the_same_settings_hold_the_same(tmp_path: Path) -> None:
    config = default_runtime_config()
    assert _held(tmp_path, config) == _held(tmp_path, config)


@pytest.mark.parametrize("path", _paths())
def test_a_changed_setting_changes_what_a_stage_holds(path: str, tmp_path: Path) -> None:
    assert _held(tmp_path, _changed(path)) != _held(tmp_path, default_runtime_config())
