"""The benchmark's LLM cache: what a key covers, replays, token counts and pacing."""

import asyncio
import hashlib
from pathlib import Path
from typing import Any

import aiohttp
import pytest
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from crawlviz.benchmark import llm_cache
from crawlviz.benchmark.llm_cache import CachedLlm, PacedLlm, ReplayMiss
from crawlviz.llm import LlmContext, LlmHandler
from crawlviz.shared import NetworkClient


async def test_llm_cache_answers_a_repeat_without_calling_the_model(tmp_path: Path) -> None:
    class Inner:
        calls = 0

        async def send(self, context: LlmContext) -> dict[str, Any]:
            self.calls += 1
            return {"labels": {"1": True}}

    inner = Inner()

    def ctx() -> LlmContext:
        return LlmContext("groq", "m", "prompt")

    first = CachedLlm(inner, tmp_path / "c.jsonl")
    await first.send(ctx())
    await first.send(ctx())
    assert (inner.calls, first.hits) == (1, 1)
    assert await CachedLlm(inner, tmp_path / "c.jsonl").send(ctx()) == {"labels": {"1": True}}
    assert inner.calls == 1


async def test_llm_cache_scopes_give_independent_realizations_and_replay_each(
    tmp_path: Path,
) -> None:
    class Inner:
        calls = 0

        async def send(self, context: LlmContext) -> dict[str, Any]:
            self.calls += 1
            return {"answer": self.calls}  # a different realization every live call

    inner, path = Inner(), tmp_path / "c.jsonl"

    def ctx() -> LlmContext:
        return LlmContext("groq", "m", "same prompt")

    rep0 = await CachedLlm(inner, path, scope="rep0").send(ctx())
    rep1 = await CachedLlm(inner, path, scope="rep1").send(ctx())
    assert rep0 != rep1 and inner.calls == 2  # repeat 1 did not replay repeat 0
    assert await CachedLlm(inner, path, scope="rep0").send(ctx()) == rep0
    assert await CachedLlm(inner, path, scope="rep1").send(ctx()) == rep1
    assert inner.calls == 2


def test_unscoped_cache_key_is_the_original_one(tmp_path: Path) -> None:
    ctx = LlmContext("groq", "m", "p")
    assert CachedLlm(None, tmp_path / "c").key(ctx) == hashlib.sha256(b"groq\0m\0p").hexdigest()
    assert CachedLlm(None, tmp_path / "c", scope="rep0").key(ctx) != CachedLlm(
        None, tmp_path / "c"
    ).key(ctx)


async def test_replay_only_never_calls_the_model_and_fails_loudly(tmp_path: Path) -> None:
    class Inner:
        calls = 0

        async def send(self, context: LlmContext) -> dict[str, Any]:
            Inner.calls += 1
            return {"x": 1}

    path = tmp_path / "c.jsonl"
    await CachedLlm(Inner(), path, scope="rep0").send(LlmContext("groq", "m", "p"))
    replay = CachedLlm(Inner(), path, scope="rep0", replay_only=True)
    assert await replay.send(LlmContext("groq", "m", "p")) == {"x": 1}
    with pytest.raises(ReplayMiss):
        await replay.send(LlmContext("groq", "m", "other prompt"))
    with pytest.raises(ReplayMiss):  # another repeat's answers are not this repeat's
        await CachedLlm(Inner(), path, scope="rep1", replay_only=True).send(
            LlmContext("groq", "m", "p")
        )
    assert Inner.calls == 1 and len(replay.replay_misses) == 1


async def test_llm_cache_counts_tokens_for_live_and_replayed_answers(tmp_path: Path) -> None:
    class Inner:
        async def send(self, context: LlmContext) -> dict[str, Any]:
            context.set_usage(100, 20)
            return {"labels": {"1": True}}

    def ctx() -> LlmContext:
        return LlmContext("groq", "m", "prompt")

    live = CachedLlm(Inner(), tmp_path / "c.jsonl")
    await live.send(ctx())
    await live.send(ctx())  # served from the cache, still costs what it cost
    assert (live.input_tokens, live.output_tokens) == (200, 40)
    replay = CachedLlm(Inner(), tmp_path / "c.jsonl", replay_only=True)
    await replay.send(ctx())
    assert (replay.input_tokens, replay.output_tokens) == (100, 20)


async def test_paced_llm_reports_waiting_while_it_backs_off(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    url = URL("https://api.example.test/v1")
    request = aiohttp.RequestInfo(url, "POST", CIMultiDictProxy(CIMultiDict()), url)

    class Limited:
        client = None
        calls = 0

        async def send(self, context: LlmContext) -> dict[str, Any]:
            self.calls += 1
            if self.calls == 1:
                raise aiohttp.ClientResponseError(request, (), status=429)
            return {"ok": True}

    seen: list[tuple[bool, bool, float]] = []
    real_sleep = asyncio.sleep

    async def fake_sleep(seconds: float) -> None:
        seen.append((paced.waiting, cached.waiting, seconds))
        await real_sleep(0)

    paced = PacedLlm(Limited())
    cached = CachedLlm(paced, Path("unused.jsonl"))
    monkeypatch.setattr("crawlviz.benchmark.llm_cache.asyncio.sleep", fake_sleep)
    await paced.send(LlmContext("groq", "m", "p"))
    assert seen == [(True, True, 15)]
    assert not paced.waiting and paced.rate_limit_seconds == 15 and paced.rate_limit_waits == 1


async def test_cache_key_separates_graph_prompt_version_provider_and_model(tmp_path: Path) -> None:
    class Inner:
        calls = 0

        async def send(self, context: LlmContext) -> dict[str, Any]:
            self.calls += 1
            return {"n": self.calls}

    inner = Inner()
    path = tmp_path / "c.jsonl"
    base: dict[str, Any] = dict(prompt_version="TOPICAL:aaa", graph_sha="g1")
    await CachedLlm(inner, path, **base).send(LlmContext("groq", "m", "p"))
    same = CachedLlm(inner, path, **base)
    assert await same.send(LlmContext("groq", "m", "p")) == {"n": 1}
    for other, ctx in (
        (dict(base, graph_sha="g2"), LlmContext("groq", "m", "p")),
        (dict(base, prompt_version="TOPICAL:bbb"), LlmContext("groq", "m", "p")),
        (base, LlmContext("openrouter", "m", "p")),
        (base, LlmContext("groq", "m2", "p")),
    ):
        assert await CachedLlm(inner, path, **other).send(ctx) != {"n": 1}
    assert inner.calls == 5


async def test_benchmark_handlers_leave_retries_to_the_benchmark(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    class NoKeys:
        def __init__(self, keys_file: Path) -> None:
            self.keys_file = keys_file

    monkeypatch.setattr(llm_cache, "KeyManager", NoKeys)
    handler = llm_cache.retry_free_handler(tmp_path / "provider_keys")
    try:
        assert handler.retry_policy.max_retries == 0
        assert handler.key_manager.keys_file == tmp_path / "provider_keys"
        # The crawler's handlers keep their own retries.
        assert LlmHandler.retry_policy.max_retries > 0
    finally:
        assert isinstance(handler.client, NetworkClient)
        await handler.client.close()
