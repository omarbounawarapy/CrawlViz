"""POST /api/v2/crawls/preflight says what to know before a crawl starts, and starts nothing."""

import json
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from crawlviz.api import crawl_launcher, crawls, start_check
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths
from crawlviz.crawl import CrawlController

BLUEPRINT = json.loads(Path("templates/wikiMD.json").read_text(encoding="utf-8"))
SAFE_LIMITS = {"max_nodes": 500, "max_depth": 5, "max_duration": 3600}


@pytest.fixture(autouse=True)
def _folders(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(crawl_launcher, "TEMPLATES_DIR", str(tmp_path))
    monkeypatch.setattr(crawls, "default_runtime_paths", lambda: RuntimePaths.under(tmp_path))
    monkeypatch.setattr(crawl_launcher, "is_offline", lambda: False)


def _save(folder: Path, **limits: Any) -> None:
    stop_conditions = {**BLUEPRINT["stop_conditions"], **limits}
    for name in [name for name, value in stop_conditions.items() if value is None]:
        del stop_conditions[name]
    blueprint = {**BLUEPRINT, "stop_conditions": stop_conditions}
    (folder / "site.json").write_text(json.dumps(blueprint), encoding="utf-8")


async def _check(**body: Any) -> httpx.Response:
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(crawls.router)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        return await client.post("/api/v2/crawls/preflight", json=body)


async def test_each_limit_is_given_beside_its_safe_value(tmp_path: Path) -> None:
    _save(tmp_path, max_nodes=120_000, max_depth=None, max_duration=60)

    reply = (await _check(blueprint_file="site.json")).json()

    assert {limit["name"]: limit["safe_value"] for limit in reply["limits"]} == SAFE_LIMITS
    assert [limit["value"] for limit in reply["limits"]] == [120_000, 5, 60]


async def test_a_missing_key_is_a_problem_and_nothing_starts(
    tmp_path: Path, crawl_controller: CrawlController
) -> None:
    _save(tmp_path)

    reply = await _check(blueprint_file="site.json")

    assert reply.status_code == 200
    assert any("API key" in problem for problem in reply.json()["problems"])
    assert not crawl_controller.running


async def test_the_llm_limits_are_the_ones_of_this_run(tmp_path: Path) -> None:
    _save(tmp_path)
    limits = {
        "max_calls_per_crawl": 7,
        "max_tokens_per_crawl": 9000,
        "max_cost_usd_per_crawl": 0.5,
    }

    reply = (await _check(blueprint_file="site.json", overrides={"llm": limits})).json()

    names = ("llm_call_limit", "llm_token_limit", "llm_cost_limit_usd")
    assert [reply[name] for name in names] == [7, 9000, 0.5]


async def test_a_recorded_run_is_checked_with_its_own_blueprint(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _save(tmp_path, max_nodes=900)
    path = tmp_path / "site.json"

    class Inputs:
        checked_blueprint = crawl_launcher.read_blueprint(path, "site.json")

    monkeypatch.setattr(start_check, "load_recorded_inputs", lambda paths, run_id: Inputs)

    reply = await _check(run_id="site-1")

    assert reply.json()["limits"][0]["value"] == 900


@pytest.mark.parametrize(
    ("body", "code"),
    [
        ({"blueprint_file": "none.json"}, "blueprint_not_found"),
        ({"blueprint_file": "site.json", "overrides": {"llm": {"x": 1}}}, "settings_invalid"),
    ],
)
async def test_what_cannot_be_checked_is_refused(
    tmp_path: Path, body: dict[str, Any], code: str
) -> None:
    _save(tmp_path)

    assert (await _check(**body)).json()["error"]["code"] == code


@pytest.mark.parametrize("body", [{}, {"blueprint_file": "a.json", "run_id": "b"}])
async def test_the_request_names_one_crawl(body: dict[str, Any]) -> None:
    assert (await _check(**body)).status_code == 422
