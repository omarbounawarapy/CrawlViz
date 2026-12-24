"""GET /config/providers/{provider}/models: what the model fields offer."""

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import crawlviz.api.config as config_routes
from crawlviz.api import config_support, provider_models
from crawlviz.api.error_handlers import crawlviz_error_response
from crawlviz.config import RuntimePaths
from crawlviz.llm import ModelCatalog
from crawlviz.shared import CrawlvizError

Requests = list[dict[str, object]]


@pytest.fixture
def asked(monkeypatch: pytest.MonkeyPatch) -> Requests:
    requests: Requests = []

    class Client:
        def __init__(self, **_options: object) -> None: ...

        async def emit_request(self, params: dict[str, object]) -> str:
            requests.append(params)
            return json.dumps({"data": [{"id": "org/chat", "providers": [{"status": "live"}]}]})

        async def close(self) -> None: ...

    monkeypatch.setattr(provider_models, "NetworkClient", Client)
    monkeypatch.setattr(provider_models, "catalog", ModelCatalog())
    return requests


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(config_support, "default_runtime_paths", lambda: paths)
    app = FastAPI()
    app.add_exception_handler(CrawlvizError, crawlviz_error_response)
    app.include_router(config_routes.router)
    return TestClient(app)


def test_the_models_a_provider_offers_are_listed(client: TestClient, asked: Requests) -> None:
    reply = client.get("/config/providers/huggingface/models")
    assert reply.json()["provider"] == "huggingface"
    assert [model["id"] for model in reply.json()["models"]] == ["org/chat"]
    assert asked[0]["url"] == "https://router.huggingface.co/v1/models"


def test_a_changed_endpoint_is_asked_for_its_own_models(
    client: TestClient, asked: Requests
) -> None:
    endpoint = "http://localhost:1234/v1/chat/completions"
    saved = client.put(
        "/config", json={"values": {"providers": {"endpoints": {"huggingface": endpoint}}}}
    )
    assert saved.status_code == 200
    client.get("/config/providers/huggingface/models")
    assert asked[0]["url"] == "http://localhost:1234/v1/models"


def test_a_missing_key_is_said_and_nothing_is_sent(client: TestClient, asked: Requests) -> None:
    reply = client.get("/config/providers/openai/models")
    assert reply.status_code == 409
    assert reply.json()["error"]["code"] == "model_list_needs_key"
    assert asked == []


def test_an_unknown_provider_is_not_found(client: TestClient, asked: Requests) -> None:
    assert client.get("/config/providers/nope/models").status_code == 404
    assert asked == []


def test_offline_no_provider_is_asked(
    client: TestClient, asked: Requests, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CRAWLVIZ_OFFLINE", "1")
    reply = client.get("/config/providers/huggingface/models")
    assert "offline" in reply.json()["error"]["message"]
    assert asked == []
