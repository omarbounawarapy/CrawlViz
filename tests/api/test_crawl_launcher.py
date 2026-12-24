"""The crawl launcher names each refused request with a code the UI can turn into words."""

import json
from pathlib import Path

import pytest

from crawlviz.api import crawl_launcher
from crawlviz.api.crawl_launcher import (
    CrawlRequest,
    PreparedCrawl,
    build_crawler,
    launch_crawl,
    prepare_crawl,
)
from crawlviz.config import RuntimePaths
from crawlviz.config.runtime_config import default_runtime_config
from crawlviz.crawl import CrawlController, Crawler, resolve_run_mode
from crawlviz.shared import CrawlvizError, ErrorCode

GOOD_BLUEPRINT = json.loads(Path("templates/wikiMD.json").read_text(encoding="utf-8"))


@pytest.fixture
def templates(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    folder = tmp_path / "templates"
    folder.mkdir()
    monkeypatch.setattr(crawl_launcher, "TEMPLATES_DIR", str(folder))
    monkeypatch.setattr(
        crawl_launcher, "default_runtime_paths", lambda: RuntimePaths.under(tmp_path)
    )
    monkeypatch.setattr(crawl_launcher, "is_offline", lambda: True)
    return folder


async def _code_for(request: CrawlRequest) -> ErrorCode:
    with pytest.raises(CrawlvizError) as raised:
        await prepare_crawl(CrawlController(), request)
    return raised.value.code


async def test_each_refusal_has_its_code(templates: Path) -> None:
    (templates / "broken.json").write_text("{", encoding="utf-8")
    assert await _code_for(CrawlRequest("../x.json")) == ErrorCode.INVALID_BLUEPRINT_NAME
    assert await _code_for(CrawlRequest("missing.json")) == ErrorCode.BLUEPRINT_NOT_FOUND
    assert await _code_for(CrawlRequest("broken.json")) == ErrorCode.BLUEPRINT_UNUSABLE


async def test_an_endpoint_override_is_refused_with_its_field(templates: Path) -> None:
    overrides = {"providers": {"endpoints": {"groq": "https://elsewhere.test"}}}
    with pytest.raises(CrawlvizError) as raised:
        await prepare_crawl(CrawlController(), CrawlRequest("wikiMD.json", overrides))
    assert raised.value.code == ErrorCode.ENDPOINT_OVERRIDE_REFUSED
    assert raised.value.field == "providers.endpoints"


async def test_invalid_overrides_are_refused_as_settings_invalid(templates: Path) -> None:
    (templates / "wikiMD.json").write_text(json.dumps(GOOD_BLUEPRINT), encoding="utf-8")
    request = CrawlRequest("wikiMD.json", {"fetch": {"min_delay": "slow"}})
    assert await _code_for(request) == ErrorCode.SETTINGS_INVALID


async def test_a_launched_crawl_is_started_under_the_id_it_returns(
    templates: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (templates / "wikiMD.json").write_text(json.dumps(GOOD_BLUEPRINT), encoding="utf-8")
    controller = CrawlController()
    started: list[tuple[str, str | None]] = []

    def record_start(template_name: str, build: object, crawl_id: str | None = None) -> None:
        started.append((template_name, crawl_id))

    monkeypatch.setattr(controller, "start", record_start)
    prepared = await prepare_crawl(controller, CrawlRequest("wikiMD.json"))
    crawl_id = launch_crawl(controller, prepared)

    assert crawl_id.startswith("wikiMD-")
    assert started == [("wikiMD.json", crawl_id)]


async def test_a_prepared_crawl_carries_its_run_mode(templates: Path) -> None:
    (templates / "wikiMD.json").write_text(json.dumps(GOOD_BLUEPRINT), encoding="utf-8")
    prepared = await prepare_crawl(CrawlController(), CrawlRequest("wikiMD.json"))
    assert prepared.run_mode.mode == "offline"
    assert not prepared.run_mode.calls_network


@pytest.mark.parametrize("offline", [True, False])
def test_the_crawl_records_whether_it_is_offline_or_live(offline: bool) -> None:
    mode = resolve_run_mode(offline=offline, provider="openrouter", model="m")
    prepared = PreparedCrawl("offline_demo.json", default_runtime_config(), None, mode)
    crawler = build_crawler(prepared, "crawl-1")
    assert isinstance(crawler, Crawler)
    assert crawler.run_mode == mode.mode
