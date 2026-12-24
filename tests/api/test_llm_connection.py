"""POST /api/v2/llm/providers/{provider}/test tries the saved address of a provider."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import config_support, llm_connection
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths
from crawlviz.config import settings_store as store

UNUSED_ADDRESS = "http://127.0.0.1:1/v1/chat/completions"


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(config_support, "default_runtime_paths", lambda: paths)
    paths.settings_file.parent.mkdir(parents=True, exist_ok=True)
    store.save_settings(
        paths.settings_file, {"providers": {"endpoints": {"local": UNUSED_ADDRESS}}}
    )
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(llm_connection.router)
    return TestClient(app)


def test_the_saved_address_is_tried(client: TestClient) -> None:
    reply = client.post("/api/v2/llm/providers/local/test", json={"model": "m"}).json()
    assert (reply["ok"], reply["problem"]) == (False, "no_server")
    assert UNUSED_ADDRESS in reply["message"]


def test_a_missing_key_is_reported_and_nothing_is_sent(client: TestClient) -> None:
    reply = client.post("/api/v2/llm/providers/openai/test", json={"model": "m"}).json()
    assert reply["problem"] == "no_key"


def test_an_unknown_provider_and_an_offline_backend_are_refused(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    unknown = client.post("/api/v2/llm/providers/nope/test", json={"model": "m"})
    assert (unknown.status_code, unknown.json()["error"]["code"]) == (404, "provider_not_found")
    monkeypatch.setenv("CRAWLVIZ_OFFLINE", "1")
    offline = client.post("/api/v2/llm/providers/local/test", json={"model": "m"})
    assert (offline.status_code, offline.json()["error"]["code"]) == (409, "offline")
