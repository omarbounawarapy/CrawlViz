"""Per-run overrides cannot redirect an LLM provider (its requests carry the API key)."""

from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import run as run_routes
from crawlviz.crawl import CrawlController

ENDPOINT_OVERRIDES = [
    {"providers": {"endpoints": {"openai": "http://attacker.example/v1"}}},
    {"providers": {"endpoints": {}}},
    {"fetch": {"min_delay": 1.0}, "providers": {"endpoints": {"groq": "https://example.org"}}},
]


@pytest.fixture
def client(crawl_controller: CrawlController) -> TestClient:
    app = FastAPI()
    app.include_router(run_routes.router)
    return TestClient(app)


@pytest.mark.parametrize("overrides", ENDPOINT_OVERRIDES)
def test_run_refuses_provider_endpoints_in_overrides(
    client: TestClient, overrides: dict[str, Any], crawl_controller: CrawlController
) -> None:
    response = client.post("/run", json={"templateName": "isi.json", "overrides": overrides})
    assert response.status_code == 422
    assert "Configuration page" in response.json()["detail"]
    assert crawl_controller.task is None


def test_other_overrides_are_not_refused_by_the_endpoint_check(client: TestClient) -> None:
    # The template does not exist, so a 404 shows the endpoint check let the request through.
    response = client.post(
        "/run", json={"templateName": "missing.json", "overrides": {"fetch": {"min_delay": 1.0}}}
    )
    assert response.status_code == 404
