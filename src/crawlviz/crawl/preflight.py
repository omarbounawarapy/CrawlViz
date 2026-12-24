"""Checks made before a crawl starts, so a missing key or a busy port is reported at once.

Each problem is a sentence that says what is wrong and what to do about it. Nothing
here reaches the network; the keys file is read only to see whether a key exists.
"""

import logging
import os
import socket
from collections.abc import Iterable
from pathlib import Path
from typing import NamedTuple

from crawlviz.config import LLM_DEFAULT_ENDPOINTS, RuntimePaths
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.crawl.ui_layer import GATEWAY_HOST
from crawlviz.llm import KEYLESS_PROVIDERS, KeyManager, TokenUsage, load_crawl_prices

logger = logging.getLogger(__name__)


class ModelChoice(NamedTuple):
    """A model the blueprint asks, by provider and model id."""

    provider: str
    model: str


def _provider_problem(
    provider: str, use: str, config: RuntimeConfig, keys_file: Path
) -> str | None:
    """Why a provider of the blueprint cannot be called, or None when it can. ``use`` says what
    it does there, as in "scores pages"."""
    if provider not in LLM_DEFAULT_ENDPOINTS:
        supported = ", ".join(sorted(LLM_DEFAULT_ENDPOINTS))
        return (
            f"The blueprint {use} with '{provider}', which CrawlViz does not support. "
            f"Choose one of {supported} in the blueprint."
        )
    if provider in KEYLESS_PROVIDERS:
        return None
    own_server = config.providers.endpoints.get(provider) != LLM_DEFAULT_ENDPOINTS[provider]
    try:
        registry = KeyManager(keys_file=keys_file).registry
    except FileNotFoundError:
        registry = {}
    except ValueError as exc:
        return (
            f"The API keys file {keys_file} could not be read ({exc}). "
            "Fix the file, or add the keys again on the Configuration page."
        )
    if registry.get(provider) or own_server:
        return None
    return (
        f"The blueprint {use} with {provider}, but no {provider} API key is saved. "
        f"Add one on the Configuration page, or choose the provider 'local' in the blueprint to "
        "use a model on your own machine."
    )


def _price_problem(
    models: Iterable[ModelChoice], config: RuntimeConfig, prices_file: Path
) -> str | None:
    """Why the crawl's cost cannot be estimated, or None when it can or need not be."""
    try:
        prices = load_crawl_prices(prices_file)
    except (OSError, ValueError) as exc:
        logger.warning("Could not read the LLM prices in %s: %s", prices_file, exc)
        return (
            f"The LLM prices file {prices_file} could not be read. Correct it, or remove it to "
            "crawl without cost estimates. The developer guide shows its format."
        )
    if config.llm.max_cost_usd_per_crawl is None:
        return None
    unpriced = sorted(
        {
            f"{choice.provider} {choice.model}"
            for choice in models
            if prices.estimate_cost_usd(choice.provider, choice.model, TokenUsage()) is None
        }
    )
    if not unpriced:
        return None
    return (
        f"The cost limit cannot be kept, because {prices_file} has no price for "
        f"{' and '.join(unpriced)}. Add it, or clear the limit on the Configuration page."
    )


def _port_problem(port: int) -> str | None:
    """Why the gateway cannot listen on ``port``, or None when it can."""
    with socket.socket() as probe:
        if os.name == "posix":
            # Match the gateway's own listener, so a port in TIME_WAIT counts as free.
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            probe.bind((GATEWAY_HOST, port))
        except OSError:
            return (
                f"Port {port} is already in use, so the live graph cannot connect. "
                "Stop whatever is using it, or choose another port under Observability "
                "on the Configuration page."
            )
    return None


def find_preflight_problems(
    scoring: ModelChoice,
    expansion: ModelChoice | None,
    config: RuntimeConfig,
    paths: RuntimePaths,
    asks_no_model: bool,
) -> list[str]:
    """Every reason the crawl cannot start right now, each in plain words.

    ``scoring`` judges the links. ``expansion`` describes the topic at the start; None when a
    saved semantic space makes that needless.

    A crawl that ``asks_no_model`` (offline, or on recorded answers alone) needs no key and
    costs nothing.
    The checks read files and probe a port, so call this off the event loop.
    """
    problems = []
    if not asks_no_model:
        uses = {scoring.provider: "scores pages"}
        if expansion is not None:
            uses.setdefault(expansion.provider, "describes its topic")
        for provider, use in uses.items():
            problems.append(_provider_problem(provider, use, config, paths.keys_file))
        models = [scoring] if expansion is None else [scoring, expansion]
        problems.append(_price_problem(models, config, paths.llm_prices_file))
    problems.append(_port_problem(config.observability.ui_port))
    return [problem for problem in problems if problem is not None]
