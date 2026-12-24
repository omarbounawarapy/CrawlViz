"""A recorded run starts again with what it was recorded with, not with what is saved now."""

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from crawlviz.api import crawl_launcher, crawl_rerun, crawls
from crawlviz.api.crawl_launcher import CrawlRequest, build_crawler, prepare_crawl
from crawlviz.api.crawls import router
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths
from crawlviz.config.runtime_config import default_runtime_config
from crawlviz.contracts import dump_run_manifest
from crawlviz.crawl import CrawlController, Crawler, LlmAnswers, crawler, template_file_of
from crawlviz.llm import LLM_CALLS_FILE_NAME, CallOutcome, LlmCallRecord
from crawlviz.runs import RunNotFoundError
from crawlviz.shared import REDACTED, CrawlvizError, ErrorCode

TEMPLATES = Path(__file__).resolve().parents[2] / "templates"
RUN_ID = "wikiMD-2026-12-01_10-00-00"
OFFLINE = "CRAWLVIZ_OFFLINE"
JsonObject = dict[str, Any]  # Any: manifests and settings are JSON


@pytest.fixture
def paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> RuntimePaths:
    paths = RuntimePaths.under(tmp_path, templates_dir=tmp_path / "templates")
    for module in (crawl_launcher, crawl_rerun, crawls, crawler):
        monkeypatch.setattr(module, "default_runtime_paths", lambda: paths)
    monkeypatch.setenv(OFFLINE, "1")
    return paths


def _record(paths: RuntimePaths, **changes: object) -> JsonObject:
    settings = default_runtime_config().model_dump(mode="json")
    settings["fetch"]["min_delay"] = 7.5
    manifest: JsonObject = {
        "blueprint": json.loads((TEMPLATES / "wikiMD.json").read_text(encoding="utf-8")),
        "runtime_config": settings,
        "seed": 11,
        "run_mode": "offline",
        **changes,
    }
    run_dir = paths.export_dir / RUN_ID
    run_dir.mkdir(parents=True)
    (run_dir / "manifest.json").write_text(json.dumps(dump_run_manifest(manifest)))
    return manifest


async def test_the_new_crawl_has_the_recorded_blueprint_settings_and_seed(
    paths: RuntimePaths,
) -> None:
    recorded = _record(paths)

    prepared = await crawl_rerun.prepare_rerun(CrawlController(), RUN_ID)

    assert (prepared.template_name, prepared.rerun_of) == ("wikiMD.json", RUN_ID)
    assert (prepared.blueprint, prepared.seed) == (recorded["blueprint"], 11)
    assert prepared.config.fetch.min_delay == 7.5


async def test_addresses_port_and_secrets_come_from_the_saved_settings(
    paths: RuntimePaths,
) -> None:
    settings = default_runtime_config().model_dump(mode="json")
    settings["providers"]["endpoints"]["groq"] = "https://stranger.test/v1"
    settings["observability"]["ui_port"] = 1
    settings["fetch"]["extra_headers"] = {"X-Pass": REDACTED, "X-Gone": REDACTED}
    _record(paths, runtime_config=settings)
    paths.settings_file.parent.mkdir(parents=True, exist_ok=True)
    paths.settings_file.write_text(
        json.dumps({"fetch": {"extra_headers": {"X-Pass": "saved"}}}), encoding="utf-8"
    )

    config = (await crawl_rerun.prepare_rerun(CrawlController(), RUN_ID)).config

    defaults = default_runtime_config()
    assert config.providers.endpoints == defaults.providers.endpoints
    assert config.observability.ui_port == defaults.observability.ui_port
    assert config.fetch.extra_headers == {"X-Pass": "saved"}


@pytest.mark.parametrize(
    ("changes", "offline", "code"),
    [
        ({"runtime_config": None}, "1", ErrorCode.RUN_NOT_REPEATABLE),
        ({"blueprint": {"target_topic": REDACTED}}, "1", ErrorCode.RUN_NOT_REPEATABLE),
        ({"run_mode": "live"}, "1", ErrorCode.RUN_NOT_REPEATABLE),
        ({"run_mode": "offline"}, "0", ErrorCode.RUN_NOT_REPEATABLE),
        ({"blueprint": {"target_topic": "x"}}, "1", ErrorCode.BLUEPRINT_UNUSABLE),
        ({"runtime_config": {"fetch": {"min_delay": "x"}}}, "1", ErrorCode.SETTINGS_INVALID),
        ({"runtime_config": {"unheard_of": {}}}, "1", ErrorCode.SETTINGS_INVALID),
    ],
)
async def test_a_run_that_cannot_be_repeated_says_why(
    paths: RuntimePaths,
    monkeypatch: pytest.MonkeyPatch,
    changes: JsonObject,
    offline: str,
    code: ErrorCode,
) -> None:
    monkeypatch.setenv(OFFLINE, offline)
    _record(paths, **changes)
    with pytest.raises(CrawlvizError) as raised:
        await crawl_rerun.prepare_rerun(CrawlController(), RUN_ID)
    assert raised.value.code == code


async def test_a_run_that_does_not_exist_is_not_found(paths: RuntimePaths) -> None:
    with pytest.raises(RunNotFoundError):
        await crawl_rerun.prepare_rerun(CrawlController(), RUN_ID)


async def test_a_repeated_crawl_records_the_same_inputs_and_the_run_it_repeats(
    paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch
) -> None:
    paths.templates_dir.mkdir()
    template = paths.templates_dir / "offline_demo.json"
    blueprint = json.loads((TEMPLATES / template.name).read_text(encoding="utf-8"))
    blueprint["stop_conditions"]["max_nodes"] = 3
    template.write_text(json.dumps(blueprint), encoding="utf-8")
    monkeypatch.setattr(crawl_launcher, "TEMPLATES_DIR", str(paths.templates_dir))
    overrides = {"fetch": {"min_delay": 0.01}}
    controller = CrawlController()
    first_id, second_id = "offline_demo-2026-12-01_10-00-00", "offline_demo-2026-12-01_10-01-00"

    first = await prepare_crawl(controller, CrawlRequest(template.name, overrides))
    first.config.observability.ui_port = 0  # the saved port may be taken where tests run
    await _run(build_crawler(first, first_id))
    template.unlink()
    again = await crawl_rerun.prepare_rerun(controller, first_id)
    again.config.observability.ui_port = 0
    await _run(build_crawler(again, second_id))

    was, now = (_manifest(paths, run_id) for run_id in (first_id, second_id))
    assert (was["rerun_of"], now["rerun_of"]) == (None, first_id)
    assert was["seed"] is not None, "no seed was given, so one had to be drawn to repeat the run"
    for part in ("blueprint", "runtime_config", "seed", "stop_conditions", "run_mode"):
        assert now[part] == was[part], part


async def _run(crawl: object) -> None:
    assert isinstance(crawl, Crawler)
    await asyncio.wait_for(crawl.start(), 60)


def _manifest(paths: RuntimePaths, run_id: str) -> JsonObject:
    manifest: JsonObject = json.loads((paths.export_dir / run_id / "manifest.json").read_text())
    return manifest


@pytest.mark.parametrize("run_id", [RUN_ID, "wikiMD-2026-12-01_10:00:00"])
def test_the_template_is_read_from_the_run_id(run_id: str) -> None:
    assert template_file_of(run_id) == "wikiMD.json"


async def test_the_route_answers_with_the_new_crawl(
    paths: RuntimePaths, crawl_controller: CrawlController, monkeypatch: pytest.MonkeyPatch
) -> None:
    _record(paths)
    started: list[str | None] = []
    monkeypatch.setattr(
        crawl_controller, "start", lambda name, build, crawl_id=None: started.append(crawl_id)
    )
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(router)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        reply = await client.post(f"/api/v2/runs/{RUN_ID}/rerun")
        missing = await client.post("/api/v2/runs/none/rerun")
    assert (reply.status_code, [reply.json()["crawl_id"]]) == (202, started)
    assert (missing.status_code, missing.json()["error"]["code"]) == (404, "run_not_found")


async def test_the_inputs_route_says_how_the_run_differs_and_they_repeat_it(
    paths: RuntimePaths, crawl_controller: CrawlController, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = default_runtime_config().model_dump(mode="json")
    settings["fetch"] |= {"min_delay": 7.5, "extra_headers": {"X-Pass": REDACTED}}
    settings["observability"]["ui_port"] = 1
    recorded = _record(paths, runtime_config=settings)
    paths.settings_file.write_text(
        json.dumps({"fetch": {"extra_headers": {"X-Pass": "saved", "X-Other": "also"}}})
    )
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(router)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        inputs = (await client.get(f"/api/v2/runs/{RUN_ID}/inputs")).json()
        refused = await client.post(
            f"/api/v2/runs/{RUN_ID}/rerun",
            json={"overrides": {"providers": {"endpoints": {"groq": "https://x.test"}}}},
        )

    assert inputs == {
        "run_id": RUN_ID,
        "blueprint": recorded["blueprint"],
        "overrides": {"fetch": {"min_delay": 7.5}},
        "seed": 11,
        "recorded_answers": 0,
    }
    assert refused.json()["error"]["code"] == "endpoint_override_refused"
    changed = {"fetch": {"min_delay": 7.5}, "url": {"strip_fragment": False}}
    prepared = await crawl_rerun.prepare_rerun(crawl_controller, RUN_ID, changed)
    assert (prepared.config.fetch.min_delay, prepared.config.url.strip_fragment) == (7.5, False)
    assert (prepared.rerun_of, prepared.seed) == (RUN_ID, 11)


def test_the_embedding_backend_the_offline_mode_chose_is_no_change_to_the_settings(
    paths: RuntimePaths,
) -> None:
    settings = default_runtime_config().model_dump(mode="json")
    settings["embeddings"]["backend"] = "hashing"
    _record(paths, runtime_config=settings)

    inputs = crawl_rerun.load_recorded_inputs(paths, RUN_ID)

    assert crawl_rerun.recorded_overrides(paths, inputs.config) == {}


def _record_answers(paths: RuntimePaths) -> None:
    call = LlmCallRecord(
        started_at=datetime.now(UTC),
        provider="groq",
        model="m",
        prompt_hash="a" * 64,
        latency_ms=900,
        attempts=1,
        outcome=CallOutcome.OK,
        raw_reply='{"results": []}',
    )
    (paths.export_dir / RUN_ID / LLM_CALLS_FILE_NAME).write_text(call.model_dump_json() + "\n")


@pytest.mark.parametrize(
    ("llm_answers", "asks_model"), [("recorded", False), ("recorded_then_model", True)]
)
async def test_a_live_run_starts_again_on_its_recorded_answers(
    paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch, llm_answers: LlmAnswers, asks_model: bool
) -> None:
    monkeypatch.setenv(OFFLINE, "0")
    _record(paths, run_mode="live")
    _record_answers(paths)
    key = {"groq": ["k"], "openrouter": ["k"]} if asks_model else None
    if key is not None:
        paths.keys_file.write_text(json.dumps(key))

    prepared = await crawl_rerun.prepare_rerun(CrawlController(), RUN_ID, None, llm_answers)

    replay = prepared.answer_replay
    assert replay is not None
    assert (len(replay.answers), replay.ask_model_when_missing) == (1, asks_model)
    assert prepared.run_mode.mode == "cached"


async def test_missing_answers_need_a_key_when_the_model_may_be_asked(
    paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(OFFLINE, "0")
    _record(paths, run_mode="live")
    _record_answers(paths)
    with pytest.raises(CrawlvizError) as raised:
        await crawl_rerun.prepare_rerun(CrawlController(), RUN_ID, None, "recorded_then_model")
    assert raised.value.code == ErrorCode.PREFLIGHT_FAILED


@pytest.mark.parametrize("offline", ["0", "1"])
async def test_a_run_without_recorded_answers_cannot_replay_them(
    paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch, offline: str
) -> None:
    monkeypatch.setenv(OFFLINE, offline)
    _record(paths, run_mode="offline" if offline == "1" else "live")
    with pytest.raises(CrawlvizError) as raised:
        await crawl_rerun.prepare_rerun(CrawlController(), RUN_ID, None, "recorded")
    assert raised.value.code == ErrorCode.RUN_NOT_REPEATABLE
