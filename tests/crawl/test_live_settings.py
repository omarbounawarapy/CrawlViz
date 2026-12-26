from crawlviz.crawl import CrawlController
from typing import Any
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from crawlviz.config.runtime_config import default_runtime_config
from crawlviz.crawl import LIVE_BINDINGS, LiveSettingsError, apply_live, live_fields
from crawlviz.api.session_token import get_session_token

# The API refuses any Host but a local one, and TestClient's default is "testserver".
LOCAL_API_URL = "http://localhost:8000"


def api_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {get_session_token()}"}


def test_every_live_field_has_a_binding() -> None:
    assert set(live_fields()) == set(LIVE_BINDINGS)


def _pipes() -> dict[str, Any]:
    return {
        "requests": SimpleNamespace(min_delay=1, jitter_max=0.2, max_backoff=10),
        "retry": SimpleNamespace(max_request_retries=3, max_scoring_retries=3),
    }


def test_apply_sets_pipeline_attributes() -> None:
    pipes = _pipes()
    cfg = apply_live(
        default_runtime_config(),
        pipes,
        {"fetch": {"min_delay": 0.25, "backoff_max": 20}, "retries": {"max_request_retries": 7}},
    )
    assert pipes["requests"].min_delay == 0.25
    assert pipes["requests"].max_backoff == 20
    assert pipes["retry"].max_request_retries == 7
    assert cfg.fetch.min_delay == 0.25


def test_rejects_non_live_and_invalid_without_side_effects() -> None:
    pipes = _pipes()
    with pytest.raises(LiveSettingsError):
        apply_live(default_runtime_config(), pipes, {"fetch": {"user_agent": "x", "min_delay": 5}})
    with pytest.raises(ValidationError):
        apply_live(default_runtime_config(), pipes, {"fetch": {"min_delay": -1}})
    assert pipes["requests"].min_delay == 1


def test_patch_live_route_without_crawl_is_409(crawl_controller: CrawlController) -> None:
    from fastapi.testclient import TestClient
    from crawlviz.app import app

    client = TestClient(app, base_url=LOCAL_API_URL, headers=api_headers())
    r = client.patch("/config/live", json={"values": {"fetch": {"min_delay": 0.5}}})
    assert r.status_code == 409


def test_patch_live_route_applies_to_running_crawler(crawl_controller: CrawlController) -> None:
    from fastapi.testclient import TestClient
    from crawlviz.crawl import Crawler
    from crawlviz.app import app

    crawler = Crawler("x.json")
    pipes = _pipes()
    crawler._pipelines = pipes
    crawl_controller.crawl = crawler
    c = TestClient(app, base_url=LOCAL_API_URL, headers=api_headers())
    r = c.patch("/config/live", json={"values": {"fetch": {"min_delay": 0.5}}})
    assert r.status_code == 200 and pipes["requests"].min_delay == 0.5
    r = c.patch("/config/live", json={"values": {"fetch": {"user_agent": "x"}}})
    assert r.status_code == 422


def test_resize_grows_and_shrinks_a_running_pipeline() -> None:
    import asyncio
    from crawlviz.events import BasePipeline

    class P(BasePipeline):
        def __init__(self) -> None:
            super().__init__(max_concurrency=2)
            self.queue: asyncio.Queue[int] = asyncio.Queue()
            self.seen: set[int] = set()

        async def _process(self, item: int, worker_id: int) -> None:
            self.seen.add(worker_id)
            await asyncio.sleep(0.05)

    async def run() -> tuple[int, int, int]:
        p = P()
        task = asyncio.create_task(p.start())
        await asyncio.sleep(0.01)
        p.resize(5)
        assert p.max_concurrency == 5
        for i in range(10):
            await p.queue.put(i)
        await p.queue.join()
        grown = len([w for w in p.workers if not w.done()])
        p.resize(1)
        await asyncio.sleep(0.2)
        shrunk = len([w for w in p.workers if not w.done()])
        await p.stop()
        await asyncio.wait_for(task, 2)
        return grown, shrunk, len(p.seen)

    grown, shrunk, seen = asyncio.run(run())
    assert (grown, shrunk) == (5, 1) and seen == 5


def test_worker_fields_are_live_via_resize() -> None:
    pipes = {"requests": SimpleNamespace(resized=None)}
    pipes["requests"].resize = lambda n: setattr(pipes["requests"], "resized", n)
    cfg = apply_live(default_runtime_config(), pipes, {"pipelines": {"fetch": {"workers": 7}}})
    assert pipes["requests"].resized == 7 and cfg.pipelines.fetch.workers == 7


def test_every_stage_with_settings_has_a_live_worker_binding() -> None:
    from crawlviz.crawl.stages import STAGES

    for spec in STAGES:
        if spec.setting is not None:
            assert LIVE_BINDINGS[f"pipelines.{spec.setting}.workers"] == (spec.key, "@resize")


def test_a_binding_whose_stage_is_not_running_refuses_the_whole_patch() -> None:
    pipes = _pipes()
    with pytest.raises(LiveSettingsError, match="score"):
        apply_live(
            default_runtime_config(),
            pipes,
            {"fetch": {"min_delay": 0.5}, "pipelines": {"score": {"workers": 2}}},
        )
    assert pipes["requests"].min_delay == 1
