"""POST /blueprints/propose-extraction: sample pages in, tried fields out."""

from pathlib import Path
from typing import Any

import aiohttp
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from crawlviz.api import config_support, extraction_proposal
from crawlviz.api.error_handlers import crawlviz_error_response
from crawlviz.config import RuntimePaths
from crawlviz.llm import LlmHandler, LlmMissingKeyError
from crawlviz.shared import CrawlvizError

SITE = {
    "https://shop.test/robots.txt": "User-agent: *\nDisallow: /private",
    "https://shop.test/1": "<html><body><h1>Lamp</h1></body></html>",
}
ANSWER = {"fields": [{"name": "title", "selector": "//h1"}]}


class Fetcher:
    def __init__(self) -> None:
        self.asked: list[str] = []
        self.closed = False

    async def emit_request(self, params: dict[str, Any]) -> str:
        self.asked.append(params["url"])
        if params["url"] in SITE:
            return SITE[params["url"]]
        info = aiohttp.RequestInfo(
            URL(params["url"]), "GET", CIMultiDictProxy(CIMultiDict()), URL(params["url"])
        )
        raise aiohttp.ClientResponseError(info, (), status=404)

    async def close(self) -> None:
        self.closed = True


@pytest.fixture
def fetcher(monkeypatch: pytest.MonkeyPatch) -> Fetcher:
    fetcher = Fetcher()
    monkeypatch.setattr(extraction_proposal, "build_page_fetcher", lambda _fetch: fetcher)
    return fetcher


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fetcher: Fetcher) -> TestClient:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(config_support, "default_runtime_paths", lambda: paths)

    async def send(_handler: LlmHandler, _context: object) -> dict[str, Any]:
        return ANSWER

    monkeypatch.setattr(LlmHandler, "send", send)
    app = FastAPI()
    app.add_exception_handler(CrawlvizError, crawlviz_error_response)
    app.include_router(extraction_proposal.router)
    return TestClient(app)


def ask(client: TestClient, *urls: str, provider: str = "groq") -> Any:
    body = {"urls": list(urls), "provider": provider, "model": "m"}
    return client.post("/blueprints/propose-extraction", json=body)


def test_fields_are_proposed_from_the_page(client: TestClient, fetcher: Fetcher) -> None:
    reply = ask(client, "https://shop.test/1", "https://shop.test/1").json()
    assert reply["fields"][0]["samples"] == ["Lamp"]
    assert fetcher.asked == ["https://shop.test/robots.txt", "https://shop.test/1"]
    assert fetcher.closed


@pytest.mark.parametrize(
    ("url", "words"),
    [("https://shop.test/private/1", "robots.txt"), ("https://shop.test/gone", "status 404")],
)
def test_a_page_that_cannot_be_read_is_named(client: TestClient, url: str, words: str) -> None:
    reply = ask(client, url)
    assert reply.status_code == 502
    assert reply.json()["error"]["code"] == "sample_page_unavailable"
    assert words in reply.json()["error"]["message"]
    assert url in reply.json()["error"]["message"]


def test_a_sample_page_does_not_redirect_past_robots_txt(
    client: TestClient, fetcher: Fetcher, monkeypatch: pytest.MonkeyPatch
) -> None:
    answer = fetcher.emit_request

    async def redirecting(params: dict[str, Any]) -> str:
        if params["url"].endswith("/moved"):
            await params["before_redirect"]("https://shop.test/private/1")
        return await answer(params)

    monkeypatch.setattr(fetcher, "emit_request", redirecting)

    reply = ask(client, "https://shop.test/moved")

    assert "robots.txt" in reply.json()["error"]["message"]


def test_a_missing_key_says_what_to_do(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    async def send(_handler: LlmHandler, _context: object) -> dict[str, Any]:
        raise LlmMissingKeyError("groq")

    monkeypatch.setattr(LlmHandler, "send", send)
    reply = ask(client, "https://shop.test/1")
    assert reply.json()["error"]["code"] == "proposal_failed"
    assert "add one on the config page" in reply.json()["error"]["message"]


@pytest.mark.parametrize("urls", [[], ["file:///etc/passwd"], ["https://a.test"] * 4])
def test_addresses_are_checked_before_anything_is_fetched(
    client: TestClient, fetcher: Fetcher, urls: list[str]
) -> None:
    assert ask(client, *urls).status_code == 422
    assert fetcher.asked == []


def test_an_unknown_provider_and_offline_mode_fetch_nothing(
    client: TestClient, fetcher: Fetcher, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert "does not support" in ask(client, "https://shop.test/1", provider="x").text
    monkeypatch.setenv("CRAWLVIZ_OFFLINE", "1")
    assert "offline" in ask(client, "https://shop.test/1").text
    assert fetcher.asked == []
