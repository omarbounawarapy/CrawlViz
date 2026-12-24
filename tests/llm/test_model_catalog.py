"""Each provider's own list of models, in the shape the UI offers."""

import asyncio
import json
from typing import Any

import pytest

from crawlviz.llm import (
    LlmHandler,
    ModelCatalog,
    ModelListError,
    ModelListKeyError,
    default_llm_endpoints,
)
from crawlviz.llm.model_catalog import models_url, read_models

ANSWERS: dict[str, dict[str, Any]] = {
    "openrouter": {
        "data": [
            {
                "id": "a/chat",
                "name": "A: Chat",
                "context_length": 8192,
                "architecture": {"output_modalities": ["text"]},
                "pricing": {"prompt": "0.0000008", "completion": "0.0000016"},
            },
            {"id": "a/draw", "architecture": {"output_modalities": ["image"]}},
        ]
    },
    "huggingface": {
        "data": [
            {
                "id": "org/chat",
                "providers": [
                    {"status": "live", "context_length": 4096},
                    {"status": "live", "context_length": 32768},
                ],
            },
            {"id": "org/gone", "providers": [{"status": "error"}]},
        ]
    },
    "openai": {"data": [{"id": "gpt-5"}, {"id": "text-embedding-3-small"}, {"id": "whisper-1"}]},
    "groq": {"data": [{"id": "llama", "context_window": 131072}, {"id": "whisper-large-v3"}]},
    "local": {"data": [{"id": "qwen3:8b"}, {"id": "nomic-embed-text"}]},
    "nvidia": {"data": [{"id": "org/chat"}, "not an entry", {"no": "id"}]},
    "anthropic": {"data": [{"id": "claude-x", "display_name": "Claude X"}], "has_more": False},
    "gemini": {
        "models": [
            {
                "name": "models/gemini-x",
                "displayName": "Gemini X",
                "inputTokenLimit": 1000000,
                "supportedGenerationMethods": ["generateContent"],
            },
            {"name": "models/embedding-1", "supportedGenerationMethods": ["embedContent"]},
        ]
    },
}
CHAT_MODELS = {
    "openrouter": "a/chat",
    "huggingface": "org/chat",
    "openai": "gpt-5",
    "groq": "llama",
    "nvidia": "org/chat",
    "local": "qwen3:8b",
    "anthropic": "claude-x",
    "gemini": "gemini-x",
}


class Client:
    def __init__(self, answer: str | Exception) -> None:
        self.answer = answer
        self.requests: list[dict[str, Any]] = []

    async def emit_request(self, params: dict[str, Any]) -> str:
        self.requests.append(params)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


@pytest.mark.parametrize("provider", sorted(LlmHandler.translators))
def test_only_chat_models_are_offered(provider: str) -> None:
    assert [m.id for m in read_models(provider, ANSWERS[provider])] == [CHAT_MODELS[provider]]


def test_prices_and_sizes_are_read_where_the_provider_gives_them() -> None:
    model = read_models("openrouter", ANSWERS["openrouter"])[0]
    assert (model.usd_per_million_input, model.usd_per_million_output) == (0.8, 1.6)
    assert model.context_tokens == 8192
    assert read_models("huggingface", ANSWERS["huggingface"])[0].context_tokens == 32768


def test_the_list_is_asked_of_the_server_that_takes_the_requests() -> None:
    urls = {p: models_url(p, e).split("?")[0] for p, e in default_llm_endpoints().items()}
    assert urls["groq"] == "https://api.groq.com/openai/v1/models"
    assert urls["anthropic"] == "https://api.anthropic.com/v1/models"
    assert urls["gemini"] == "https://generativelanguage.googleapis.com/v1beta/models"
    assert models_url("openai", "http://localhost:1234/v1/chat/completions") == (
        "http://localhost:1234/v1/models"
    )


@pytest.mark.parametrize(
    ("provider", "header"),
    [("anthropic", "x-api-key"), ("gemini", "x-goog-api-key"), ("groq", "Authorization")],
)
def test_a_key_travels_in_a_header_and_the_list_is_fetched_once(provider: str, header: str) -> None:
    client = Client(json.dumps(ANSWERS[provider]))
    catalog = ModelCatalog()

    async def twice() -> None:
        for _ in range(2):
            await catalog.models(provider, default_llm_endpoints()[provider], "sk-1", client)

    asyncio.run(twice())
    assert len(client.requests) == 1
    assert "sk-1" in client.requests[0]["headers"][header]
    assert "sk-1" not in client.requests[0]["url"]


def test_a_provider_that_needs_a_key_is_not_asked_without_one() -> None:
    client = Client("{}")
    with pytest.raises(ModelListKeyError, match="Add a key"):
        asyncio.run(
            ModelCatalog().models("openai", default_llm_endpoints()["openai"], None, client)
        )
    assert client.requests == []


@pytest.mark.parametrize("answer", ["<html>", "{}", "[]", RuntimeError("Bearer sk-1")])
def test_a_failure_says_what_to_do_and_leaks_nothing(answer: str | Exception) -> None:
    with pytest.raises(ModelListError, match="could not be listed") as raised:
        asyncio.run(ModelCatalog().models("groq", "https://x.test/v1", "sk-1", Client(answer)))
    assert "sk-1" not in raised.value.message
