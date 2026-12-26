"""Every UI-editable setting must reach the object that uses it, persist,
and validate. Wiring is checked on a real Crawler built from a
non-default RuntimeConfig, so a setting that is declared but never read
fails here."""

from crawlviz.shared import NetworkClient
from typing import Any
from pathlib import Path
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import crawlviz.api.config as config_routes
from crawlviz.api import config_support, crawl_launcher
from crawlviz.api.session_token import get_session_token
import crawlviz.api.run as run_routes
from crawlviz.config import settings_store as store
from crawlviz.config import RuntimePaths
from crawlviz.priority.strategy import DEFAULT_WEIGHTS
from crawlviz.config.runtime_config import RuntimeConfig, default_runtime_config
from crawlviz.crawl import STAGES, Crawler, StageSpec, build_page_fetcher
from crawlviz.llm.key_manager import KeyManager
from crawlviz.llm.llm_handler import LlmHandler
from crawlviz.nlp import NLPService
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from tests.crawl.test_event_wiring import FAKE_BLUEPRINT, Fake, build_pipelines

# The API refuses any Host but a local one, and TestClient's default is "testserver".
LOCAL_API_URL = "http://localhost:8000"


def api_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {get_session_token()}"}


UI_AGENT = "UI/1 (+https://example.org/bot)"

OVERRIDES = {
    "fetch": {
        "min_delay": 2.5,
        "jitter_max": 0.7,
        "backoff_start": 0.5,
        "backoff_max": 20.0,
        "backoff_growth": 3.0,
        "backoff_success_decay": 0.25,
        "backoff_failure_decay": 0.75,
        "user_agent": "TestBot/9 (+https://example.org/bot)",
        "respect_robots": False,
        "accept_language": "fr",
        "extra_headers": {"X-Test": "1"},
    },
    "pipelines": {
        "filter": {"workers": 2, "max_queue_size": 5},
        "prioritize": {"workers": 3},
        "transform": {"workers": 5},
        "debug_log": {"workers": 1},
        "fetch": {"workers": 6},
        "score": {"workers": 2},
        "retry": {"workers": 2},
    },
    "retries": {
        "max_request_retries": 9,
        "max_scoring_retries": 8,
        "base_delay": 0.1,
        "growth": 3.0,
        "empty_score_demotion": 7,
        "fetch_retry_demotion": 4,
    },
    "scoring_cascade": {
        "percentile_bucketing": False,
        "low_percentile": 10.0,
        "high_percentile": 90.0,
        "percentile_min_links": 3,
        "max_llm_links_per_node": 11,
        "llm_batch_size": 4,
    },
    "priority": {"nlp_bias": 30, "llm_bias": 70},
    "observability": {"debug_enabled": False, "ui_port": 9001},
    "run": {"seed": 5},
}


def build(tmp_path: Path, overrides: dict[str, Any] = OVERRIDES) -> tuple[Crawler, dict[str, Any]]:
    cfg = store.load_runtime_config(None, overrides)
    crawler = Crawler("wikiMD.json", config=cfg, paths=RuntimePaths.under(tmp_path))
    crawler._load_blueprint_config(FAKE_BLUEPRINT)
    return crawler, build_pipelines(crawler)


def test_fetch_settings_reach_requests_pipeline(tmp_path: Path) -> None:
    _, p = build(tmp_path)
    r = p["requests"]
    assert (r.min_delay, r.jitter_max, r.backoff_start, r.max_backoff) == (2.5, 0.7, 0.5, 20.0)
    assert (r.backoff_growth, r.backoff_success_decay, r.backoff_failure_decay) == (3.0, 0.25, 0.75)
    assert r.headers["User-Agent"] == "TestBot/9 (+https://example.org/bot)"
    assert r.headers["Accept-Language"] == "fr"
    assert r.headers["X-Test"] == "1"
    assert r.robots is None
    assert r.max_concurrency == 6


def test_fetch_settings_reach_the_page_fetcher() -> None:
    limits = {
        "http_total_timeout": 12.0,
        "http_connect_timeout": 3.0,
        "max_response_bytes": 2_000_000,
    }
    fetcher = build_page_fetcher(store.load_runtime_config(None, {"fetch": limits}).fetch)
    assert (fetcher.total_timeout, fetcher.connect_timeout) == (12.0, 3.0)
    size_limits = {strategy.max_response_bytes for strategy in fetcher._strategies.values()}
    assert size_limits == {2_000_000}


def test_private_addresses_are_blocked_unless_the_config_allows_them() -> None:
    blocked = build_page_fetcher(store.load_runtime_config(None, OVERRIDES).fetch)
    assert blocked.allow_private_addresses is False
    allowed_overrides = {"fetch": {"allow_private_addresses": True}}
    allowed = build_page_fetcher(store.load_runtime_config(None, allowed_overrides).fetch)
    assert allowed.allow_private_addresses is True


def test_worker_counts_reach_every_pipeline(tmp_path: Path) -> None:
    crawler, p = build(tmp_path)
    assert p["filtering"].max_concurrency == 2
    assert p["filtering"].queue.maxsize == 5
    assert p["priority"].max_concurrency == 3
    assert p["transformation"].max_concurrency == 5
    assert p["debug"].max_concurrency == 1
    assert p["debug"].enabled is False
    assert p["scoring"].max_concurrency == 2
    assert p["retry"].max_concurrency == 2
    assert crawler.fetch_concurrency == 6 and crawler.ui_port == 9001 and crawler.seed == 5


@pytest.mark.parametrize("spec", [s for s in STAGES if s.setting], ids=lambda s: s.setting)
def test_each_stage_reads_its_own_workers_and_queue_bound(tmp_path: Path, spec: StageSpec) -> None:
    _, p = build(tmp_path, {"pipelines": {spec.setting: {"workers": 7, "max_queue_size": 13}}})
    assert (p[spec.key].max_concurrency, p[spec.key].queue.maxsize) == (7, 13)
    others = [p[s.key].queue.maxsize for s in STAGES if s.setting and s is not spec]
    assert set(others) == {0}


def test_cascade_fractions_export_and_run_settings(tmp_path: Path) -> None:
    fractions = {
        "low_threshold": 0.11,
        "high_threshold": 0.88,
        "high_score_llm_fraction": 0.21,
        "low_score_sample_fraction": 0.31,
        "high_score_random_fraction": 0.41,
    }
    overrides = {
        "scoring_cascade": fractions,
        "export": {"batch_size": 7},
        "llm": {
            "max_calls_per_crawl": 19,
            "max_tokens_per_crawl": 5000,
            "max_cost_usd_per_crawl": 0.25,
        },
    }
    crawler, p = build(tmp_path, overrides)
    assert {name: getattr(p["scoring"], name) for name in fractions} == fractions
    assert p["exporting"].batch_size == 7
    budget = p["scoring"].call_budget
    assert (budget.limit, budget.max_tokens, budget.max_cost_usd) == (19, 5000, 0.25)


def test_retry_cascade_priority_settings(tmp_path: Path) -> None:
    _, p = build(tmp_path)
    rt = p["retry"]
    assert (rt.max_request_retries, rt.max_scoring_retries, rt.retry_base_delay) == (9, 8, 0.1)
    assert (rt.retry_growth, rt.empty_score_demotion, rt.fetch_retry_demotion) == (3.0, 7, 4)
    s = p["scoring"]
    assert s.percentile_bucketing is False and (s.low_percentile, s.high_percentile) == (10.0, 90.0)
    assert (s.percentile_min_links, s.max_llm_links, s.llm_batch_size) == (3, 11, 4)
    assert (p["priority"]._nlp_weight, p["priority"]._llm_weight) == (0.3, 0.7)


def test_live_view_limits_reach_the_snapshot(tmp_path: Path) -> None:
    crawler, _ = build(tmp_path, NEW_KNOBS)
    crawler._build_ui_layer()
    snapshot = crawler._telemetry.snapshot
    assert (snapshot._candidates.maxlen, snapshot._errors.maxlen) == (7, 3)


def test_defaults_keep_the_previous_behaviour(tmp_path: Path) -> None:
    crawler, p = build(tmp_path, {})
    assert (p["filtering"].max_concurrency, p["priority"].max_concurrency) == (10, 10)
    assert (p["transformation"].max_concurrency, p["debug"].max_concurrency) == (3, 2)
    assert p["requests"].max_concurrency == 4 and p["scoring"].max_concurrency == 1
    assert p["requests"].min_delay == 1.0 and p["requests"].max_backoff == 10.0
    assert crawler.ui_port == 8765


def test_a_run_without_a_seed_draws_its_own(tmp_path: Path) -> None:
    first, _ = build(tmp_path / "a", {})
    second, _ = build(tmp_path / "b", {})
    assert isinstance(first.seed, int) and first.seed != second.seed


def test_explicit_ctor_args_beat_config(tmp_path: Path) -> None:
    cfg = store.load_runtime_config(None, OVERRIDES)
    c = Crawler(
        "wikiMD.json",
        config=cfg,
        paths=RuntimePaths.under(tmp_path),
        fetch_concurrency=1,
        ui_port=1234,
        seed=2,
    )
    assert (c.fetch_concurrency, c.ui_port, c.seed) == (1, 1234, 2)


@pytest.mark.parametrize(
    "bad",
    [
        {"fetch": {"backoff_start": 5, "backoff_max": 1}},
        {"fetch": {"http_connect_timeout": 99, "http_total_timeout": 5}},
        {"scoring_cascade": {"low_percentile": 80, "high_percentile": 20}},
        {"scoring_cascade": {"low_threshold": 0.9, "high_threshold": 0.1}},
        {"pipelines": {"filter": {"workers": 0}}},
        {"priority": {"nlp_bias": 0, "llm_bias": 0}},
    ],
)
def test_invalid_settings_are_rejected(bad: dict[str, Any]) -> None:
    with pytest.raises(Exception):
        store.load_runtime_config(None, bad)


def test_store_persists_only_the_difference(tmp_path: Path) -> None:
    f = tmp_path / "settings.json"
    store.save_settings(f, {"fetch": {"min_delay": 3.0}})
    assert json.loads(f.read_text()) == {"schema_version": 2, "fetch": {"min_delay": 3.0}}
    store.save_settings(f, {"pipelines": {"filter": {"workers": 4}}})
    cfg = store.load_runtime_config(f, {"fetch": {"min_delay": 0.0}})
    assert cfg.fetch.min_delay == 0.0  # override beats stored
    assert cfg.pipelines.filter.workers == 4  # stored beats default
    assert cfg.pipelines.prioritize.workers == 10  # untouched stays default
    store.reset_settings(f, "fetch")
    assert "fetch" not in json.loads(f.read_text())
    store.reset_settings(f)
    assert json.loads(f.read_text()) == {"schema_version": 2}


def test_a_header_taken_out_of_the_settings_is_gone(tmp_path: Path) -> None:
    f = tmp_path / "settings.json"
    store.save_settings(f, {"fetch": {"extra_headers": {"X-Kept": "1", "X-Gone": "2"}}})

    for_one_run = store.load_runtime_config(f, {"fetch": {"extra_headers": {}}})
    saved = store.save_settings(f, {"fetch": {"extra_headers": {"X-Kept": "1"}}})

    assert for_one_run.fetch.extra_headers == {}
    assert saved.fetch.extra_headers == {"X-Kept": "1"}
    assert store.load_runtime_config(f).fetch.extra_headers == {"X-Kept": "1"}


def test_a_patch_with_one_weight_keeps_the_other_weights(tmp_path: Path) -> None:
    changed = store.load_runtime_config(
        None, {"nlp": {"composite_weights": {"boilerplate_score": 0}}}
    )
    weights = default_runtime_config().nlp.composite_weights | {"boilerplate_score": 0}
    assert changed.nlp.composite_weights == weights


def test_invalid_save_writes_nothing(tmp_path: Path) -> None:
    f = tmp_path / "settings.json"
    with pytest.raises(Exception):
        store.save_settings(f, {"fetch": {"min_delay": -1}})
    assert not f.exists()


def test_default_runtime_config_ignores_stored_settings(tmp_path: Path) -> None:
    store.save_settings(tmp_path / "settings.json", {"fetch": {"min_delay": 9.0}})
    assert default_runtime_config().fetch.min_delay == 1.0


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, RuntimePaths]:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(config_support, "default_runtime_paths", lambda: paths)
    monkeypatch.setattr(crawl_launcher, "default_runtime_paths", lambda: paths)
    app = FastAPI()
    app.include_router(config_routes.router)
    return TestClient(app), paths


def test_config_routes_round_trip(client: tuple[TestClient, RuntimePaths]) -> None:
    c, paths = client
    r = c.put("/config", json={"values": {"fetch": {"user_agent": UI_AGENT}}})
    assert r.status_code == 200 and r.json()["fetch"]["user_agent"] == UI_AGENT
    assert c.get("/config").json()["fetch"]["user_agent"] == UI_AGENT
    assert c.get("/config/defaults").json()["fetch"]["user_agent"] != UI_AGENT
    assert c.get("/config/stored").json() == {"fetch": {"user_agent": UI_AGENT}}
    assert c.post("/config/reset", params={"section": "fetch"}).status_code == 200
    assert c.get("/config/stored").json() == {}
    assert c.post("/config/reset", params={"section": "nope"}).status_code == 404


def test_config_validation_errors_are_structured(client: tuple[TestClient, RuntimePaths]) -> None:
    c, _ = client
    r = c.put("/config", json={"values": {"pipelines": {"filter": {"workers": 0}}}})
    assert r.status_code == 422
    assert r.json()["detail"]["errors"][0]["path"].startswith("pipelines.filter.workers")
    v = c.post("/config/validate", json={"values": {"fetch": {"min_delay": -1}}}).json()
    assert v["valid"] is False and v["errors"]


def test_schema_marks_apply_mode_and_widgets(client: tuple[TestClient, RuntimePaths]) -> None:
    c, _ = client
    schema = c.get("/config/schema").json()
    fetch = schema["$defs"]["FetchConfig"]["properties"]
    assert fetch["min_delay"]["ui_apply"] == "live"
    assert fetch["extra_headers"]["ui_widget"] == "headers"


def test_keys_are_masked_and_removable(client: tuple[TestClient, RuntimePaths]) -> None:
    c, paths = client
    secret = "sk-secret-value-1234"
    assert c.post("/keys", json={"provider": "groq", "key": secret}).status_code == 200
    listing = c.get("/keys")
    assert secret not in listing.text
    entry = listing.json()["groq"][0]
    assert entry["last4"] == "1234"
    assert json.loads(paths.keys_file.read_text())["groq"] == [secret]
    assert c.post("/keys", json={"provider": "nope", "key": "x"}).status_code == 422
    assert c.delete(f"/keys/groq/{entry['id']}").status_code == 200
    assert c.get("/keys").json() == {}
    assert c.delete("/keys/groq/missing").status_code == 404


def test_key_manager_cooldown_and_last_key_removal(tmp_path: Path) -> None:
    f = tmp_path / "keys.json"
    f.write_text(json.dumps({"groq": ["aaaaaaaa"]}))
    km = KeyManager(cooldown=5, keys_file=f)
    assert km.cooldown == 5
    assert km.remove_key("groq", km.fingerprint("aaaaaaaa")) is True
    assert json.loads(f.read_text()) == {}


def test_llm_options_use_each_providers_request_shape() -> None:
    h = LlmHandler(
        KeyManager.__new__(KeyManager), client=NetworkClient(), max_tokens=77, temperature=0.3
    )
    openai_like: dict[str, dict[str, Any]] = {"data": {"model": "m", "messages": []}}
    h._apply_options("groq", openai_like)
    assert openai_like["data"]["max_tokens"] == 77 and openai_like["data"]["temperature"] == 0.3
    gemini: dict[str, dict[str, Any]] = {"data": {"contents": []}}
    h._apply_options("gemini", gemini)
    assert gemini["data"]["generationConfig"] == {"maxOutputTokens": 77, "temperature": 0.3}
    plain = LlmHandler(KeyManager.__new__(KeyManager), client=NetworkClient())
    untouched = {"data": {"model": "m"}}
    plain._apply_options("groq", untouched)
    assert untouched["data"] == {"model": "m"}


def test_run_overrides_are_validated(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(crawl_launcher, "default_runtime_paths", lambda: paths)
    tpl = tmp_path / "t"
    tpl.mkdir()
    monkeypatch.setattr(crawl_launcher, "TEMPLATES_DIR", str(tpl))
    with open("templates/wikiMD.json", encoding="utf-8") as f:
        (tpl / "wikiMD.json").write_text(f.read())
    app = FastAPI()
    app.include_router(run_routes.router)
    c = TestClient(app)
    r = c.post(
        "/run", json={"templateName": "wikiMD.json", "overrides": {"fetch": {"min_delay": -5}}}
    )
    assert r.status_code == 422
    assert isinstance(RuntimeConfig.model_validate({}), RuntimeConfig)


NEW_KNOBS: dict[str, dict[str, Any]] = {
    "fetch": {"respect_robots": True, "robots_ttl_seconds": 30.0},
    "nlp": {
        "target_top_k": 4,
        "cluster_eps": 0.5,
        "cluster_min_samples": 3,
        "link_context_length": 40,
    },
    "run": {"stop_check_interval": 0.5, "shutdown_grace": 1.5},
    "observability": {"snapshot_max_candidates": 7, "snapshot_max_errors": 3},
    "priority": {
        name + "_weights": {k: 0.0 for k in DEFAULT_WEIGHTS[name]} | {"target_similarity": 1.0}
        for name in ("aggressive", "balanced", "exploration")
    },
}


def test_new_knobs_reach_their_objects(tmp_path: Path) -> None:
    _, p = build(tmp_path, NEW_KNOBS)
    assert p["requests"].robots.ttl == 30.0
    assert p["processing"].link_context_length == 40
    assert p["stopping"].check_interval == 0.5

    class N:
        _nlp_vector = None

    class L:
        nlp_vector = {"target_similarity": 0.5, "novelty_injection": 0.9}
        score = None

    class Node:
        def get_depth(self) -> int:
            return 3

    # weights merge over the defaults, so the rest are zeroed
    assert p["priority"].strategy(Node(), L(), 1.0, 0.0) == 0.5


def test_snapshot_bounds_and_url_rules(tmp_path: Path) -> None:
    from crawlviz.telemetry import CrawlStateSnapshot
    from crawlviz.shared import configure_url_normalization, normalize_url

    snap = CrawlStateSnapshot(max_candidates=7, max_errors=3)
    assert snap._candidates.maxlen == 7 and snap._errors.maxlen == 3
    try:
        configure_url_normalization(strip_fragment=False, strip_trailing_slash=False)
        assert normalize_url("http://a.b/x/#y") == "http://a.b/x/#y"
    finally:
        configure_url_normalization()
    assert normalize_url("http://a.b/x/#y") == "http://a.b/x"


async def test_nlp_and_embedding_settings_reach_their_objects(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def skip_bootstrap(service: NLPService) -> None:
        """Building the first space asks the LLM; no setting under test is read there."""

    monkeypatch.setattr(NLPService, "start", skip_bootstrap)
    overrides = {
        "nlp": {**NEW_KNOBS["nlp"], "composite_weights": {"target_similarity": 0.9}},
        "embeddings": {
            "backend": "hashing",
            "buffer_max_size": 17,
            "flush_interval_seconds": 4.0,
            "flush_threshold": 6,
        },
    }
    cfg = store.load_runtime_config(None, overrides)
    crawler = Crawler("wikiMD.json", config=cfg, paths=RuntimePaths.under(tmp_path))
    expansion = {"llm_type": "groq", "llm_model": "m"}
    crawler._load_blueprint_config({**FAKE_BLUEPRINT, "expansion": expansion})

    unused: Any = Fake()
    nlp_service, space_updater, _ = await crawler._build_nlp_subsystem(unused, unused)

    assert isinstance(nlp_service.engine, HashingEmbeddingEngine)
    features = nlp_service.features.settings
    assert features.target_top_k == 4
    assert (features.cluster_eps, features.cluster_min_samples) == (0.5, 3)
    assert features.composite_weights == cfg.nlp.composite_weights
    assert features.composite_weights["target_similarity"] == 0.9
    assert (space_updater.flush_interval, space_updater.flush_threshold) == (4.0, 6)
    assert nlp_service.buffer_manager is space_updater.buffer
    assert space_updater.buffer.max_size == 17


def test_unknown_priority_weight_rejected() -> None:
    with pytest.raises(Exception):
        store.load_runtime_config(None, {"priority": {"balanced_weights": {"bogus": 1}}})


def test_robots_ttl_refetches_after_expiry(monkeypatch: pytest.MonkeyPatch) -> None:
    import asyncio
    from types import SimpleNamespace
    from crawlviz.fetch import robots
    from crawlviz.fetch import RobotsPolicy

    class F:
        calls = 0

        async def emit_request(self, req: dict[str, Any]) -> str:
            F.calls += 1
            return "User-agent: *\nDisallow: /no"

        async def close(self) -> None:
            pass

    clock = [1000.0]
    monkeypatch.setattr(robots, "time", SimpleNamespace(monotonic=lambda: clock[0]))

    async def run(ttl: float) -> int:
        F.calls = 0
        r = RobotsPolicy(F(), "ua", None, ttl)
        await r.allowed("http://h/x")
        clock[0] += 100
        await r.allowed("http://h/x")
        return F.calls

    assert asyncio.run(run(0.0)) == 1
    assert asyncio.run(run(50.0)) == 2


def test_presets_and_export(client: tuple[TestClient, RuntimePaths]) -> None:
    c, _ = client
    r = c.get("/config/presets")
    assert r.status_code == 200 and "polite" in r.json()["builtin"]
    body = r.json()
    assert set(body["descriptions"]) == set(body["builtin"])
    assert c.put("/config", json={"values": {"fetch": {"min_delay": 4.0}}}).status_code == 200
    assert c.get("/config/export").json() == {"fetch": {"min_delay": 4.0}}
    assert c.put("/config/presets/mine").json() == {"saved": "mine"}
    assert c.put("/config/presets/polite").status_code == 422
    assert (
        c.put("/config/presets/bad", json={"values": {"fetch": {"min_delay": -1}}}).status_code
        == 422
    )
    assert c.post("/config/presets/fast/apply").json()["fetch"]["min_delay"] == 0.2
    assert c.post("/config/presets/mine/apply").json()["fetch"]["min_delay"] == 4.0
    assert c.delete("/config/presets/mine").status_code == 200
    assert c.post("/config/presets/mine/apply").status_code == 404
    assert (
        c.post("/config/presets/frugal/apply").json()["scoring_cascade"]["high_score_llm_fraction"]
        == 0.1
    )


def test_prompts_and_endpoints_reach_their_objects(tmp_path: Path) -> None:
    from crawlviz.llm import PromptBuilder

    cfg = store.load_runtime_config(
        None,
        {
            "prompts": {
                "scoring_system": "SYS",
                "scoring_rules": "RULES:\n- only this",
                "strategy_contexts": {"TOPICAL": "custom ctx"},
            },
            "providers": {"endpoints": {"groq": "http://localhost:9/v1/chat"}},
        },
    )
    crawler = Crawler("wikiMD.json", config=cfg, paths=RuntimePaths.under(tmp_path))
    crawler._load_blueprint_config(FAKE_BLUEPRINT)
    pr = cfg.prompts
    text = PromptBuilder(
        "cats", "TOPICAL", pr.scoring_system, pr.scoring_rules, pr.strategy_contexts
    ).build_prompt([])
    assert text.startswith("SYS") and "- only this" in text and "custom ctx" in text
    assert "OUTPUT FORMAT" in text and "Score range" not in text

    from crawlviz.llm.llm_handler import LlmHandler

    h = LlmHandler(KeyManager.__new__(KeyManager), endpoints=cfg.providers.endpoints)
    assert h.endpoints == {"groq": "http://localhost:9/v1/chat"}
    params = {"url": "x"}
    ctx = type("C", (), {"get_model_information": lambda s: "m"})()
    h._apply_endpoint("groq", params, ctx)
    assert params["url"] == "http://localhost:9/v1/chat"


def test_invalid_prompt_and_endpoint_rejected() -> None:
    for bad in (
        {"prompts": {"scoring_system": ""}},
        {"prompts": {"strategy_contexts": {"NOPE": "x"}}},
        {"providers": {"endpoints": {"groq": "ftp://x"}}},
        {"providers": {"endpoints": {"mystery": "http://x"}}},
    ):
        with pytest.raises(Exception):
            store.load_runtime_config(None, bad)


def test_running_crawl_sees_key_changes(tmp_path: Path) -> None:
    f = tmp_path / "keys.json"
    f.write_text('{"groq": ["aaaaaaaa1111"]}')
    km = KeyManager(keys_file=f)
    f.write_text('{"groq": ["aaaaaaaa1111", "bbbbbbbb2222"], "openai": ["cccccccc3333"]}')
    km.reload()
    assert km.registry["groq"] == ["aaaaaaaa1111", "bbbbbbbb2222"]
    assert "openai" in km.registry and km.indexes["openai"] == 0
    f.write_text('{"openai": ["cccccccc3333"]}')
    km.reload()
    assert "groq" not in km.registry


def test_queue_bound_none_is_unbounded_and_legacy_zero_migrates(tmp_path: Path) -> None:
    cfg = store.load_runtime_config(None, {"pipelines": {"filter": {"max_queue_size": 0}}})
    assert cfg.pipelines.filter.max_queue_size is None
    assert default_runtime_config().pipelines.fetch.max_queue_size is None
    _, p = build(tmp_path, {"pipelines": {"filter": {"max_queue_size": 5}}})
    assert p["filtering"].queue.maxsize == 5
    assert p["requests"].queue.maxsize == 0


def test_cascade_pair_hints_in_schema() -> None:
    props = RuntimeConfig.model_json_schema()["$defs"]["ScoringCascadeConfig"]["properties"]
    assert props["low_threshold"]["ui_pair"] == "high_threshold"
    assert props["high_percentile"]["ui_pair"] == "low_percentile"
    assert list(props)[0] == "percentile_bucketing"


def test_prompt_preview_uses_draft_wording_and_matches_builder() -> None:
    from fastapi.testclient import TestClient

    from crawlviz.app import app
    from crawlviz.llm import PromptBuilder

    client = TestClient(app, base_url=LOCAL_API_URL, headers=api_headers())
    res = client.post(
        "/config/prompts/preview",
        json={
            "target": "tea",
            "strategy": "EXPLORATION",
            "scoring_rules": "RULES:\n- be brief",
            "strategy_contexts": {"EXPLORATION": "Roam widely."},
        },
    )
    assert res.status_code == 200
    data = res.json()
    ids = [b["id"] for b in data["blocks"]]
    assert ids == ["system", "task", "context", "candidates", "rules", "output", "constraints"]
    assert "Roam widely." in data["prompt"] and "- be brief" in data["prompt"]
    assert "target_topic: tea" in data["prompt"]
    assert {b["id"]: b["kind"] for b in data["blocks"]}["output"] == "locked"
    assert data["prompt"] == "\n\n".join(b["text"] for b in data["blocks"])
    assert PromptBuilder("x").build_blocks([])[0][0] == "system"
    assert client.post("/config/prompts/preview", json={"strategy": "NOPE"}).status_code == 422
