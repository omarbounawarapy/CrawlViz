"""Coverage for the OpenAI/Anthropic/Gemini translators added alongside the
existing OpenRouter integration, and for their wiring into LlmHandler.

Mirrors the style of test_results_mapper.py: translators are pure static
methods (translate_request/translate_response), so most of this is direct
unit testing with fake, lightweight stand-ins -- no real API keys, no real
network calls. The end-to-end tests at the bottom fake only NetworkClient
and KeyManager, to prove each new provider is actually reachable through
LlmHandler.send(), not just implemented as an unused class.
"""

from typing import Any, cast
from pathlib import Path

import aiohttp
import pytest
from crawlviz.nlp import ExpansionContext
from crawlviz.llm.local_translator import LocalTranslator
from crawlviz.scoring import ScoringContext

from crawlviz.llm import (
    AnthropicTranslator,
    GeminiTranslator,
    GroqTranslator,
    HuggingFaceTranslator,
    KeyManager,
    LlmContext,
    LlmHandler,
    LlmMissingKeyError,
    NvidiaTranslator,
    OpenAITranslator,
    OpenRouterTranslator,
)


class FakeNetworkClient:
    """Stands in for crawlviz.shared.NetworkClient: records the params it
    was called with and returns a preset canned response instead of
    making a real HTTP request.
    """

    def __init__(self, canned_response: dict[str, Any]) -> None:
        self.canned_response = canned_response
        self.last_params: dict[str, Any] = {}

    async def emit_request(self, params: dict[str, Any]) -> dict[str, Any]:
        self.last_params = params
        return self.canned_response


def make_key_manager(monkeypatch: pytest.MonkeyPatch, keys: dict[str, list[str]]) -> KeyManager:
    """Builds a real KeyManager without touching keys.json on disk."""
    monkeypatch.setattr(KeyManager, "load_keys", lambda self: keys)
    return KeyManager(keys_file=Path("unused-keys.json"))


# =====================================================================
# Provider selection
# =====================================================================


class TestProviderSelection:
    def test_every_provider_is_registered(self) -> None:
        assert dict[str, object](LlmHandler.translators) == {
            "openrouter": OpenRouterTranslator,
            "openai": OpenAITranslator,
            "anthropic": AnthropicTranslator,
            "gemini": GeminiTranslator,
            "nvidia": NvidiaTranslator,
            "groq": GroqTranslator,
            "huggingface": HuggingFaceTranslator,
            "local": LocalTranslator,
        }

    async def test_unknown_provider_raises_before_any_request_is_sent(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_manager = make_key_manager(monkeypatch, {})
        fake_client = FakeNetworkClient(canned_response={})
        handler = LlmHandler(key_manager, client=fake_client)

        ctx = ScoringContext("not-a-real-provider", "some-model", "prompt")

        try:
            await handler.send(ctx)
            raise AssertionError("expected ValueError for an unregistered provider")
        except ValueError as e:
            assert "not-a-real-provider" in str(e)

        # The existing, unmodified behavior: translation happens before any
        # network call, so an unknown provider never reaches the client.
        assert fake_client.last_params == {}


# =====================================================================
# OpenAI
# =====================================================================


class TestOpenAITranslator:
    def test_translate_request_shape(self) -> None:
        ctx = ScoringContext("openai", "gpt-4o-mini", "score these links")
        ctx.set_key("sk-test-openai-key")

        params = OpenAITranslator.translate_request(ctx)

        assert params["method"] == "POST"
        assert params["url"] == "https://api.openai.com/v1/chat/completions"
        assert params["headers"]["Authorization"] == "Bearer sk-test-openai-key"
        assert params["data"]["model"] == "gpt-4o-mini"
        assert params["data"]["messages"] == [{"role": "user", "content": "score these links"}]

    def test_translate_response_plain_json(self) -> None:
        response = {
            "choices": [{"message": {"content": '{"results": {"https://a.com": {"score": 90}}}'}}]
        }
        assert OpenAITranslator.translate_response(response) == {
            "results": {"https://a.com": {"score": 90}}
        }

    def test_translate_response_strips_markdown_fences(self) -> None:
        response = {
            "choices": [{"message": {"content": '```json\n{"descriptions": ["a", "b"]}\n```'}}]
        }
        assert OpenAITranslator.translate_response(response) == {"descriptions": ["a", "b"]}

    def test_translate_response_malformed_yields_empty_dict(self) -> None:
        assert OpenAITranslator.translate_response({"unexpected": "shape"}) == {}
        assert (
            OpenAITranslator.translate_response(
                {"choices": [{"message": {"content": "not json at all"}}]}
            )
            == {}
        )


# =====================================================================
# Anthropic
# =====================================================================


class TestAnthropicTranslator:
    def test_translate_request_shape(self) -> None:
        ctx = ScoringContext("anthropic", "claude-3-5-sonnet-latest", "score these links")
        ctx.set_key("sk-ant-test-key")

        params = AnthropicTranslator.translate_request(ctx)

        assert params["method"] == "POST"
        assert params["url"] == "https://api.anthropic.com/v1/messages"
        # Anthropic auth is x-api-key, NOT an Authorization/Bearer header.
        assert params["headers"]["x-api-key"] == "sk-ant-test-key"
        assert "Authorization" not in params["headers"]
        assert params["headers"]["anthropic-version"] == "2023-06-01"
        assert params["data"]["model"] == "claude-3-5-sonnet-latest"
        # max_tokens is required by Anthropic's API; CrawlViz's contexts
        # don't carry one, so the translator must supply a default.
        assert params["data"]["max_tokens"] == AnthropicTranslator.DEFAULT_MAX_TOKENS
        assert params["data"]["messages"] == [{"role": "user", "content": "score these links"}]

    def test_translate_response_single_text_block(self) -> None:
        response = {
            "content": [{"type": "text", "text": '{"results": {"https://a.com": {"score": 42}}}'}]
        }
        assert AnthropicTranslator.translate_response(response) == {
            "results": {"https://a.com": {"score": 42}}
        }

    def test_translate_response_joins_multiple_text_blocks(self) -> None:
        response = {
            "content": [
                {"type": "text", "text": '{"descriptions": '},
                {"type": "text", "text": '["a", "b"]}'},
            ]
        }
        assert AnthropicTranslator.translate_response(response) == {"descriptions": ["a", "b"]}

    def test_translate_response_strips_markdown_fences(self) -> None:
        response = {"content": [{"type": "text", "text": '```json\n{"score": 1}\n```'}]}
        assert AnthropicTranslator.translate_response(response) == {"score": 1}

    def test_translate_response_malformed_yields_empty_dict(self) -> None:
        assert AnthropicTranslator.translate_response({"content": []}) == {}
        assert (
            AnthropicTranslator.translate_response(
                {"content": [{"type": "text", "text": "not json"}]}
            )
            == {}
        )
        assert (
            AnthropicTranslator.translate_response(
                {"type": "error", "error": {"message": "overloaded"}}
            )
            == {}
        )


# =====================================================================
# Gemini
# =====================================================================


class TestGeminiTranslator:
    def test_translate_request_shape(self) -> None:
        ctx = ScoringContext("gemini", "gemini-1.5-flash", "score these links")
        ctx.set_key("gm-test-key")

        params = GeminiTranslator.translate_request(ctx)

        assert params["method"] == "POST"
        # Model is embedded in the URL path, not a body field.
        assert params["url"] == (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            "gemini-1.5-flash:generateContent"
        )
        assert "model" not in params["data"]
        assert params["headers"]["x-goog-api-key"] == "gm-test-key"
        assert "Authorization" not in params["headers"]
        assert params["data"]["contents"] == [{"parts": [{"text": "score these links"}]}]

    def test_translate_response_single_part(self) -> None:
        response = {
            "candidates": [
                {"content": {"parts": [{"text": '{"results": {"https://a.com": {"score": 7}}}'}]}}
            ]
        }
        assert GeminiTranslator.translate_response(response) == {
            "results": {"https://a.com": {"score": 7}}
        }

    def test_translate_response_joins_multiple_parts(self) -> None:
        response = {
            "candidates": [
                {"content": {"parts": [{"text": '{"descriptions": ['}, {"text": '"a"]}'}]}}
            ]
        }
        assert GeminiTranslator.translate_response(response) == {"descriptions": ["a"]}

    def test_translate_response_empty_candidates_yields_empty_dict(self) -> None:
        # e.g. a prompt blocked by safety filtering comes back with no candidates.
        assert GeminiTranslator.translate_response({"candidates": []}) == {}

    def test_translate_response_malformed_yields_empty_dict(self) -> None:
        assert GeminiTranslator.translate_response({"unexpected": "shape"}) == {}


# =====================================================================
# NVIDIA (NIM)
# =====================================================================


class TestNvidiaTranslator:
    def test_translate_request_shape(self) -> None:
        ctx = ScoringContext("nvidia", "meta/llama-3.1-70b-instruct", "score these links")
        ctx.set_key("nvapi-test-key")

        params = NvidiaTranslator.translate_request(ctx)

        assert params["method"] == "POST"
        assert params["url"] == "https://integrate.api.nvidia.com/v1/chat/completions"
        assert params["headers"]["Authorization"] == "Bearer nvapi-test-key"
        assert params["data"]["model"] == "meta/llama-3.1-70b-instruct"
        assert params["data"]["messages"] == [{"role": "user", "content": "score these links"}]

    def test_translate_response_plain_json(self) -> None:
        response = {
            "choices": [{"message": {"content": '{"results": {"https://a.com": {"score": 33}}}'}}]
        }
        assert NvidiaTranslator.translate_response(response) == {
            "results": {"https://a.com": {"score": 33}}
        }

    def test_translate_response_strips_markdown_fences(self) -> None:
        response = {"choices": [{"message": {"content": '```json\n{"descriptions": ["c"]}\n```'}}]}
        assert NvidiaTranslator.translate_response(response) == {"descriptions": ["c"]}

    def test_translate_response_malformed_yields_empty_dict(self) -> None:
        assert NvidiaTranslator.translate_response({"unexpected": "shape"}) == {}
        assert (
            NvidiaTranslator.translate_response(
                {"choices": [{"message": {"content": "not json at all"}}]}
            )
            == {}
        )


# =====================================================================
# End-to-end through LlmHandler.send() -- proves reachability, not just
# that the classes exist.
# =====================================================================


class TestEndToEndThroughLlmHandler:
    async def test_openai_reachable_via_scoring_context(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_manager = make_key_manager(monkeypatch, {"openai": ["sk-test"]})
        fake_client = FakeNetworkClient(
            {"choices": [{"message": {"content": '{"results": {"https://a.com": {"score": 5}}}'}}]}
        )
        handler = LlmHandler(key_manager, client=fake_client)

        ctx = ScoringContext("openai", "gpt-4o-mini", "score these links")
        result = await handler.send(ctx)

        assert result == {"results": {"https://a.com": {"score": 5}}}
        assert fake_client.last_params["url"] == "https://api.openai.com/v1/chat/completions"
        assert fake_client.last_params["headers"]["Authorization"] == "Bearer sk-test"

    async def test_anthropic_reachable_via_expansion_context(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_manager = make_key_manager(monkeypatch, {"anthropic": ["sk-ant-test"]})
        fake_client = FakeNetworkClient(
            {"content": [{"type": "text", "text": '{"descriptions": ["expanded topic"]}'}]}
        )
        handler = LlmHandler(key_manager, client=fake_client)

        ctx = ExpansionContext("anthropic", "claude-3-5-sonnet-latest", "expand this topic")
        result = await handler.send(ctx)

        assert result == {"descriptions": ["expanded topic"]}
        assert fake_client.last_params["headers"]["x-api-key"] == "sk-ant-test"

    async def test_gemini_reachable_via_scoring_context(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_manager = make_key_manager(monkeypatch, {"gemini": ["gm-test"]})
        fake_client = FakeNetworkClient(
            {"candidates": [{"content": {"parts": [{"text": '{"results": {}}'}]}}]}
        )
        handler = LlmHandler(key_manager, client=fake_client)

        ctx = ScoringContext("gemini", "gemini-1.5-flash", "score these links")
        result = await handler.send(ctx)

        assert result == {"results": {}}
        assert "gemini-1.5-flash:generateContent" in fake_client.last_params["url"]

    async def test_nvidia_reachable_via_scoring_context(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_manager = make_key_manager(monkeypatch, {"nvidia": ["nvapi-test"]})
        fake_client = FakeNetworkClient(
            {"choices": [{"message": {"content": '{"results": {"https://a.com": {"score": 12}}}'}}]}
        )
        handler = LlmHandler(key_manager, client=fake_client)

        ctx = ScoringContext("nvidia", "meta/llama-3.1-70b-instruct", "score these links")
        result = await handler.send(ctx)

        assert result == {"results": {"https://a.com": {"score": 12}}}
        assert (
            fake_client.last_params["url"] == "https://integrate.api.nvidia.com/v1/chat/completions"
        )
        assert fake_client.last_params["headers"]["Authorization"] == "Bearer nvapi-test"

    async def test_provider_without_keys_sends_no_request(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        # A provider with no stored key gets no request at all: sending one would put
        # "Bearer None" on the wire and spend a call on a certain auth failure.
        key_manager = make_key_manager(monkeypatch, {})
        fake_client = FakeNetworkClient({"choices": [{"message": {"content": "{}"}}]})
        handler = LlmHandler(key_manager, client=fake_client)

        ctx = ScoringContext("openai", "gpt-4o-mini", "score these links")
        with pytest.raises(LlmMissingKeyError):
            await handler.send(ctx)

        assert fake_client.last_params == {}


# =====================================================================
# Groq
# =====================================================================


class TestGroqTranslator:
    def test_translate_request_shape(self) -> None:
        ctx = ScoringContext("groq", "llama-3.3-70b-versatile", "score these links")
        ctx.set_key("gsk-test-key")

        params = GroqTranslator.translate_request(ctx)

        assert params["method"] == "POST"
        assert params["url"] == "https://api.groq.com/openai/v1/chat/completions"
        assert params["headers"]["Authorization"] == "Bearer gsk-test-key"
        assert params["data"]["model"] == "llama-3.3-70b-versatile"
        assert params["data"]["messages"] == [{"role": "user", "content": "score these links"}]

    def test_translate_response_strips_markdown_fences(self) -> None:
        response = {"choices": [{"message": {"content": '```json\n{"descriptions": ["c"]}\n```'}}]}
        assert GroqTranslator.translate_response(response) == {"descriptions": ["c"]}

    def test_translate_response_malformed_yields_empty_dict(self) -> None:
        assert GroqTranslator.translate_response({"unexpected": "shape"}) == {}

    async def test_groq_reachable_via_scoring_context(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_manager = make_key_manager(monkeypatch, {"groq": ["gsk-test"]})
        fake_client = FakeNetworkClient({"choices": [{"message": {"content": '{"results": {}}'}}]})
        handler = LlmHandler(key_manager, client=fake_client)

        ctx = ScoringContext("groq", "llama-3.3-70b-versatile", "score these links")
        assert await handler.send(ctx) == {"results": {}}
        assert fake_client.last_params["headers"]["Authorization"] == "Bearer gsk-test"


# =====================================================================
# Token usage
# =====================================================================
class TestTokenUsage:
    def test_each_translator_reads_its_providers_usage_block(self) -> None:
        openai_shape = {"usage": {"prompt_tokens": 120, "completion_tokens": 30}}
        for translator in (
            OpenAITranslator,
            GroqTranslator,
            NvidiaTranslator,
            OpenRouterTranslator,
        ):
            assert translator.translate_usage(openai_shape) == (120, 30)
        assert AnthropicTranslator.translate_usage(
            {"usage": {"input_tokens": 7, "output_tokens": 3}}
        ) == (7, 3)
        assert GeminiTranslator.translate_usage(
            {"usageMetadata": {"promptTokenCount": 9, "candidatesTokenCount": 4}}
        ) == (9, 4)

    def test_gemini_thinking_tokens_count_as_output(self) -> None:
        # Thinking models report their hidden reasoning apart from the answer;
        # both are generated and billed as output.
        usage = {"promptTokenCount": 9, "candidatesTokenCount": 4, "thoughtsTokenCount": 120}
        assert GeminiTranslator.translate_usage({"usageMetadata": usage}) == (9, 124)

    def test_anthropic_cached_prompt_tokens_count_as_input(self) -> None:
        usage = {
            "input_tokens": 7,
            "cache_creation_input_tokens": 100,
            "cache_read_input_tokens": 50,
            "output_tokens": 3,
        }
        assert AnthropicTranslator.translate_usage({"usage": usage}) == (157, 3)

    def test_counts_that_are_not_whole_non_negative_numbers_are_ignored(self) -> None:
        usage = {"prompt_tokens": True, "completion_tokens": -5}
        assert OpenAITranslator.translate_usage({"usage": usage}) == (0, 0)
        assert GeminiTranslator.translate_usage({"usageMetadata": "n/a"}) == (0, 0)

    def test_a_response_without_usage_counts_as_zero(self) -> None:
        assert GroqTranslator.translate_usage({"choices": []}) == (0, 0)
        assert AnthropicTranslator.translate_usage("not a dict") == (0, 0)

    async def test_the_handler_leaves_the_usage_on_the_context(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_manager = make_key_manager(monkeypatch, {"groq": ["gsk-test"]})
        client = FakeNetworkClient(
            {
                "choices": [{"message": {"content": '{"results": {}}'}}],
                "usage": {"prompt_tokens": 55, "completion_tokens": 11},
            }
        )
        ctx = ScoringContext("groq", "m", "p")
        await LlmHandler(key_manager, client=client).send(ctx)
        assert ctx.get_usage() == (55, 11)


# =====================================================================
# Rejected-key handling
# =====================================================================


class RejectingClient:
    """Returns 401 for any key in `bad`, a canned response otherwise."""

    def __init__(self, bad: set[str], canned: dict[str, Any]) -> None:
        self.bad, self.canned, self.calls = bad, canned, 0

    async def emit_request(self, params: dict[str, Any]) -> dict[str, Any]:
        self.calls += 1
        if params["headers"]["Authorization"].removeprefix("Bearer ") in self.bad:
            raise aiohttp.ClientResponseError(
                cast(Any, None), (), status=401, message="Unauthorized"
            )
        return self.canned


class TestRejectedKeys:
    async def test_401_key_is_dropped_and_request_retried_with_next_key(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        km = make_key_manager(monkeypatch, {"openrouter": ["good", "bad"]})
        client = RejectingClient({"bad"}, {"choices": [{"message": {"content": '{"a": 1}'}}]})
        handler = LlmHandler(km, client=client)

        for _ in range(3):
            assert await handler.send(ScoringContext("openrouter", "m", "p")) == {"a": 1}

        assert km.registry["openrouter"] == ["good"]
        assert client.calls == 4  # one wasted call on "bad", then only "good"

    async def test_last_key_is_never_dropped(self, monkeypatch: pytest.MonkeyPatch) -> None:
        km = make_key_manager(monkeypatch, {"openrouter": ["bad"]})
        handler = LlmHandler(km, client=RejectingClient({"bad"}, {}))

        with pytest.raises(aiohttp.ClientResponseError):
            await handler.send(ScoringContext("openrouter", "m", "p"))
        assert km.registry["openrouter"] == ["bad"]


def test_hugging_face_takes_the_openai_format_at_its_own_address() -> None:
    context = LlmContext("huggingface", model_information="org/chat", prompt="p")
    context.set_key("hf-1")
    request = HuggingFaceTranslator.translate_request(context)
    assert request["url"] == "https://router.huggingface.co/v1/chat/completions"
    assert request["headers"]["Authorization"] == "Bearer hf-1"
    assert request["data"]["model"] == "org/chat"
