"""What to know before a crawl starts: limits above the safe defaults, and what would refuse it.

Nothing here starts or refuses a crawl; `crawl_launcher.prepare_crawl` does that.
"""

import asyncio
from dataclasses import dataclass
from typing import Any, Literal, get_args

from crawlviz.api.crawl_launcher import (
    find_start_problems,
    load_run_settings,
    read_blueprint,
    refuse_endpoint_overrides,
    template_path_of,
)
from crawlviz.api.crawl_rerun import load_answer_replay, load_recorded_inputs
from crawlviz.config import RuntimePaths
from crawlviz.config.blueprint_schema import Blueprint, stop_condition_defaults
from crawlviz.crawl import ASK_MODEL, LlmAnswers

LimitName = Literal["max_nodes", "max_depth", "max_duration"]
LIMIT_NAMES: tuple[LimitName, ...] = get_args(LimitName)


@dataclass(frozen=True)
class CrawlLimit:
    """One limit of the crawl beside the default, which is safe for a small site."""

    name: LimitName
    value: float
    safe_value: float


@dataclass(frozen=True)
class StartCheck:
    limits: list[CrawlLimit]
    llm_call_limit: int | None
    llm_token_limit: int | None
    llm_cost_limit_usd: float | None
    problems: list[str]


async def check_blueprint_file(
    paths: RuntimePaths,
    blueprint_file: str,
    overrides: dict[str, Any] | None,  # Any: a partial RuntimeConfig as JSON
) -> StartCheck:
    """The check for a crawl of a blueprint file.

    Raises:
        CrawlvizError: If the blueprint or the settings cannot be used.
    """
    blueprint = read_blueprint(template_path_of(blueprint_file), blueprint_file)
    return await _check(paths, blueprint, overrides)


async def check_recorded_run(
    paths: RuntimePaths,
    run_id: str,
    overrides: dict[str, Any] | None,  # Any: a partial RuntimeConfig as JSON
    llm_answers: LlmAnswers = ASK_MODEL,
) -> StartCheck:
    """The check for a crawl that repeats a recorded run with ``overrides``.

    Raises:
        CrawlvizError: If the run cannot be repeated or the settings cannot be used.
    """
    blueprint = load_recorded_inputs(paths, run_id).checked_blueprint
    await asyncio.to_thread(load_answer_replay, paths, run_id, llm_answers)
    return await _check(paths, blueprint, overrides, llm_answers)


async def _check(
    paths: RuntimePaths,
    blueprint: Blueprint,
    overrides: dict[str, Any] | None,  # Any: a partial RuntimeConfig as JSON
    llm_answers: LlmAnswers = ASK_MODEL,
) -> StartCheck:
    refuse_endpoint_overrides(overrides)
    config = load_run_settings(paths, overrides)
    _, problems = await find_start_problems(blueprint, config, paths, llm_answers)
    return StartCheck(
        limits=_limits(blueprint),
        llm_call_limit=config.llm.max_calls_per_crawl,
        llm_token_limit=config.llm.max_tokens_per_crawl,
        llm_cost_limit_usd=config.llm.max_cost_usd_per_crawl,
        problems=problems,
    )


def _limits(blueprint: Blueprint) -> list[CrawlLimit]:
    safe = stop_condition_defaults()
    return [
        CrawlLimit(name, getattr(blueprint.stop_conditions, name), safe[name])
        for name in LIMIT_NAMES
    ]
