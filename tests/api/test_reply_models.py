"""The typed replies of the settings, key and run routes keep the bodies the UI reads."""

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import config_support
from crawlviz.api import run as run_routes
from crawlviz.api.config import router as config_router
from crawlviz.config import RuntimePaths
from crawlviz.config.runtime_config import default_runtime_config


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    paths = RuntimePaths.under(tmp_path, templates_dir=tmp_path / "templates")
    monkeypatch.setattr(config_support, "default_runtime_paths", lambda: paths)
    app = FastAPI()
    app.include_router(config_router)
    app.include_router(run_routes.router)
    return TestClient(app)


def test_the_defaults_reply_is_the_settings_model_unchanged(client: TestClient) -> None:
    expected = json.loads(default_runtime_config().model_dump_json())

    assert client.get("/config/defaults").json() == expected


def test_a_settings_check_names_values_only_when_they_can_be_used(client: TestClient) -> None:
    usable = client.post("/config/validate", json={"values": {"fetch": {"min_delay": 3.0}}})
    unusable = client.post("/config/validate", json={"values": {"fetch": {"min_dellay": 3.0}}})

    assert usable.json() == {
        "valid": True,
        "errors": [],
        "values": {"fetch": {"min_delay": 3.0}},
    }
    assert set(unusable.json()) == {"valid", "errors"}
    assert unusable.json()["errors"][0]["path"] == "fetch.min_dellay"


def test_a_saved_key_is_listed_masked(client: TestClient) -> None:
    key_id = client.post("/keys", json={"provider": "groq", "key": "gsk-abcdefgh1234"}).json()["id"]

    assert client.get("/keys").json()["groq"] == [
        {"id": key_id, "last4": "1234", "last_used": None}
    ]
    assert client.get("/config/providers").json()["groq"]["keys"] == 1


def test_stopping_with_no_crawl_says_so_and_nothing_else(client: TestClient) -> None:
    assert client.post("/stop").json() == {"stopped": False, "detail": "No active crawl"}


def test_a_blueprint_without_a_model_does_not_hide_the_models_of_the_others(
    client: TestClient, tmp_path: Path
) -> None:
    templates = tmp_path / "templates"
    templates.mkdir()
    (templates / "a-draft.json").write_text(json.dumps({"target": "x"}))
    whole = {
        "scoring": {"params": {"scoring_type": "groq", "model_information": "model-a"}},
        "expansion": {"llm_type": "groq", "llm_model": "model-b"},
    }
    (templates / "b-whole.json").write_text(json.dumps(whole))

    assert client.get("/config/providers").json()["groq"]["models"] == ["model-a", "model-b"]
