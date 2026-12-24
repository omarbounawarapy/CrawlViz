"""A model on the operator's machine: no key, its own timeout, and a test of the connection."""

import asyncio
import json
from collections.abc import AsyncIterator, Awaitable, Callable
from pathlib import Path

import pytest
from aiohttp import web

from crawlviz.llm import (
    ConnectionCheck,
    ConnectionReport,
    KeyManager,
    LlmHandler,
    RequestTimeouts,
    RetryPolicy,
)
from crawlviz.shared import NetworkClient

MODEL = "qwen3:8b"
Handler = Callable[[web.Request], Awaitable[web.StreamResponse]]


def _chat(content: str) -> Handler:
    async def answer(request: web.Request) -> web.Response:
        assert "Authorization" not in request.headers
        body = await request.json()
        if body["model"] != MODEL:
            return web.json_response({"error": {"message": "model not found"}}, status=404)
        return web.json_response({"choices": [{"message": {"content": content}}]})

    return answer


async def _models(_request: web.Request) -> web.Response:
    return web.json_response({"data": [{"id": MODEL}]})


async def _never(_request: web.Request) -> web.Response:
    await asyncio.Event().wait()
    raise AssertionError("unreachable: the event is never set")


@pytest.fixture
async def serve(tmp_path: Path) -> AsyncIterator[Callable[..., Awaitable[ConnectionReport]]]:
    """Starts a local server with the given chat handler and tests the connection to it."""
    runners: list[web.AppRunner] = []

    async def check(
        chat: Handler, *, model: str = MODEL, path: str = "/v1/chat/completions"
    ) -> ConnectionReport:
        app = web.Application()
        app.router.add_post("/v1/chat/completions", chat)
        app.router.add_get("/v1/models", _models)
        runner = web.AppRunner(app)
        runners.append(runner)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        return await _check(tmp_path, f"http://127.0.0.1:{runner.addresses[0][1]}{path}", model)

    yield check
    for runner in runners:
        await runner.cleanup()


async def _check(tmp_path: Path, endpoint: str, model: str = MODEL) -> ConnectionReport:
    client = NetworkClient(allow_private_addresses=True)
    llm = LlmHandler(
        KeyManager.load_or_create(tmp_path / "keys.json"),
        client=client,
        endpoints={"local": endpoint},
        timeouts=RequestTimeouts(local=0.3),
    )
    llm.retry_policy = RetryPolicy(max_retries=0)
    try:
        return await ConnectionCheck(llm, "local", endpoint).run(model)
    finally:
        await client.close()


async def test_a_local_model_answers_without_a_key(
    serve: Callable[..., Awaitable[ConnectionReport]],
) -> None:
    report = await serve(_chat(json.dumps({"ready": True})))
    assert (report.ok, report.problem) == (True, None)


@pytest.mark.parametrize(
    ("chat", "options", "problem", "advice"),
    [
        (_chat("{}"), {"model": "other"}, "model_missing", f"It has {MODEL}. With Ollama"),
        (_chat("{}"), {"path": "/v2/chat"}, "wrong_address", "Correct the address"),
        (_chat("Sure! I am ready."), {}, "unusable_answer", "larger model"),
        (_never, {}, "timeout", "request timeout"),
    ],
)
async def test_a_failure_says_what_to_do(
    serve: Callable[..., Awaitable[ConnectionReport]],
    chat: Handler,
    options: dict[str, str],
    problem: str,
    advice: str,
) -> None:
    report = await serve(chat, **options)
    assert (report.ok, report.problem) == (False, problem)
    assert advice in report.message


async def test_a_server_that_is_not_running_is_said(tmp_path: Path) -> None:
    report = await _check(tmp_path, "http://127.0.0.1:1/v1/chat/completions")
    assert report.problem == "no_server"
    assert "ollama serve" in report.message


def test_only_a_local_model_gets_longer_than_the_page_timeout() -> None:
    unset = RequestTimeouts.from_settings(None, 30)
    assert (unset.for_provider("openai"), unset.for_provider("local")) == (30, 300)
    chosen = RequestTimeouts.from_settings(90, 30)
    assert (chosen.for_provider("openai"), chosen.for_provider("local")) == (90, 90)
