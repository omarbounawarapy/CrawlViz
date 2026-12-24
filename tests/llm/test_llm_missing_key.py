"""A provider with no stored key gets no request: the call ends with a typed error instead."""

from pathlib import Path
from typing import Any

import pytest

from crawlviz.llm import (
    CallOutcome,
    KeyManager,
    LlmHandler,
    LlmMissingKeyError,
    RecentCalls,
    llm_state,
)
from crawlviz.llm.llm_status import KEYS_MISSING
from crawlviz.scoring import ScoringContext

PROVIDER = "openai"


class CountingClient:
    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []  # Any: a provider's request

    async def emit_request(self, params: dict[str, Any]) -> dict[str, object]:
        self.requests.append(params)
        return {"choices": [{"message": {"content": "{}"}}]}


@pytest.fixture
def no_keys(monkeypatch: pytest.MonkeyPatch) -> KeyManager:
    monkeypatch.setattr(KeyManager, "load_keys", lambda self: {})
    return KeyManager(keys_file=Path("unused-keys.json"))


async def test_a_provider_without_a_key_is_not_sent_a_request(no_keys: KeyManager) -> None:
    client = CountingClient()
    handler = LlmHandler(no_keys, client=client)

    with pytest.raises(LlmMissingKeyError) as raised:
        await handler.send(ScoringContext(PROVIDER, "model-x", "prompt"))

    assert client.requests == []
    error = raised.value
    assert error.outcome is CallOutcome.NO_KEY
    assert error.attempts == 0
    assert "openai" in str(error) and "None" not in str(error)


async def test_your_own_server_is_asked_without_a_key(no_keys: KeyManager) -> None:
    client = CountingClient()
    own_server = "http://127.0.0.1:1234/v1/chat/completions"
    handler = LlmHandler(no_keys, client=client, endpoints={PROVIDER: own_server})

    await handler.send(ScoringContext(PROVIDER, "model-x", "prompt"))

    (request,) = client.requests
    assert request["url"] == own_server
    assert set(request["headers"]) == {"Content-Type", "Accept"}


def test_a_call_without_a_key_shows_the_keys_as_missing() -> None:
    state = llm_state(RecentCalls().after(CallOutcome.NO_KEY, None))
    assert (state.state, state.reason) == ("failed", KEYS_MISSING)
