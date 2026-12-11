"""Calls count against the crawl when they may have cost money, and only then."""

import asyncio
import json
from pathlib import Path

import pytest

from crawlviz.llm import (
    LLM_CALLS_FILE_NAME,
    CallOutcome,
    KeyManager,
    LlmCallLog,
    LlmCallRecorder,
    LlmHandler,
)
from crawlviz.scoring import ScoringContext
from tests.llm.test_llm_call_recorder import make_record

PROVIDER = "openai"
SECRET_KEY = "sk-test-secret-key-0123456789"


class HangingProvider:
    """A provider that takes the request and never answers."""

    def __init__(self) -> None:
        self.received = asyncio.Event()

    async def emit_request(self, params: dict[str, object]) -> dict[str, object]:
        self.received.set()
        await asyncio.Event().wait()
        raise AssertionError("unreachable: the event is never set")


@pytest.fixture
def key_manager(monkeypatch: pytest.MonkeyPatch) -> KeyManager:
    monkeypatch.setattr(KeyManager, "load_keys", lambda self: {PROVIDER: [SECRET_KEY]})
    return KeyManager(keys_file=Path("unused-keys.json"))


async def test_a_call_that_never_reached_the_provider_is_not_counted_as_spent() -> None:
    recorder = LlmCallRecorder(None, budget_calls=1)
    await recorder.record(
        make_record(outcome="no_key", attempts=0, input_tokens=0, output_tokens=0)
    )
    totals = recorder.totals
    assert (totals.calls, totals.failed_calls, totals.remaining_calls) == (0, 1, 1)


async def test_a_call_cancelled_after_it_was_sent_is_recorded(
    key_manager: KeyManager, tmp_path: Path
) -> None:
    calls_file = tmp_path / LLM_CALLS_FILE_NAME
    recorder = LlmCallRecorder(calls_file)
    provider = HangingProvider()
    handler = LlmHandler(key_manager, client=provider, call_log=LlmCallLog(recorder))

    call = asyncio.create_task(handler.send(ScoringContext(PROVIDER, "model-x", "prompt")))
    await provider.received.wait()
    call.cancel()
    with pytest.raises(asyncio.CancelledError):
        await call

    [line] = calls_file.read_text().splitlines()
    assert json.loads(line)["outcome"] == CallOutcome.CANCELLED
    assert recorder.totals.calls == 1
