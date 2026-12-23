"""The long offline demo blueprint: valid, and set up to run for at least two minutes."""

import asyncio
import json
from pathlib import Path
from typing import Any

import pytest

from crawlviz.config import TEMPLATES_DIR, RuntimePaths
from crawlviz.config.blueprint_schema import validate_blueprint
from crawlviz.config.runtime_config import default_runtime_config
from crawlviz.crawl import Crawler
from crawlviz.offline import build_offline_session
from crawlviz.offline.session import find_site_script
from crawlviz.offline.site_script import RateLimitedFetcher

BLUEPRINT_FILE = "offline_demo_long.json"
MIN_DEMO_SECONDS = 120
CRAWL_TIMEOUT_SECONDS = 120
# Past the script's last 429 episode, and few enough pages for a test.
SHORT_PAGE_BUDGET = 80


def _load_blueprint() -> dict[str, Any]:  # Any: a blueprint is JSON read from disk
    blueprint: dict[str, Any] = json.loads(
        (Path(TEMPLATES_DIR) / BLUEPRINT_FILE).read_text(encoding="utf-8")
    )
    return blueprint


def test_long_demo_blueprint_validates() -> None:
    blueprint = validate_blueprint(_load_blueprint())

    assert blueprint.blueprint_id == BLUEPRINT_FILE.removesuffix(".json")


def test_long_demo_stops_on_time_not_on_page_count() -> None:
    """A time limit past two minutes is what keeps the demo running that long."""
    conditions = validate_blueprint(_load_blueprint()).stop_conditions

    assert conditions.max_duration >= MIN_DEMO_SECONDS
    assert conditions.no_progress_timeout < conditions.max_duration


def test_long_demo_seed_is_on_the_domain_it_declares() -> None:
    blueprint = validate_blueprint(_load_blueprint())
    domain_urls = {domain.base_url for domain in blueprint.domains.values()}

    for seed in blueprint.seeds:
        assert seed.domain in domain_urls
        assert seed.url.startswith(seed.domain)


@pytest.mark.parametrize("seed", [0, 1])
async def test_long_demo_crawls_on_through_every_429_episode(tmp_path: Path, seed: int) -> None:
    script = find_site_script(BLUEPRINT_FILE)
    assert script is not None
    assert script.rate_limit_episodes[-1].after_fetches < SHORT_PAGE_BUDGET
    blueprint = _load_blueprint()
    blueprint["stop_conditions"]["max_nodes"] = SHORT_PAGE_BUDGET
    templates = tmp_path / "templates"
    templates.mkdir()
    (templates / BLUEPRINT_FILE).write_text(json.dumps(blueprint), encoding="utf-8")
    config = default_runtime_config()
    # The demo's own pace would take over a minute; a changed setting wins over the script.
    config.fetch.min_delay = 0.0
    config.fetch.jitter_max = 0.0
    config.fetch.backoff_start = 0.01
    config.fetch.backoff_max = 0.01
    session = build_offline_session(config, BLUEPRINT_FILE)
    crawler = Crawler(
        BLUEPRINT_FILE,
        config=session.config,
        paths=RuntimePaths.under(tmp_path, templates_dir=templates),
        seed=seed,
        ui_port=0,
        llm=session.llm,
        fetcher=session.fetcher,
    )

    await asyncio.wait_for(crawler.start(), CRAWL_TIMEOUT_SECONDS)

    assert isinstance(session.fetcher, RateLimitedFetcher)
    assert len(session.fetcher.fetched) == SHORT_PAGE_BUDGET
    refused = sum(episode.rejected_requests for episode in script.rate_limit_episodes)
    assert session.fetcher.rate_limited == refused
