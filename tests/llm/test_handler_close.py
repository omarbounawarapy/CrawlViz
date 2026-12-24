from pathlib import Path
from typing import Any

import pytest

from crawlviz.llm import KeyManager, LlmHandler


class _Session:
    def __init__(self) -> None:
        self.closed = False

    async def emit_request(self, params: dict[str, Any]) -> Any:
        return {}

    async def close(self) -> None:
        self.closed = True


class _NothingToClose:
    async def emit_request(self, params: dict[str, Any]) -> Any:
        return {}


@pytest.fixture
def keys(tmp_path: Path) -> KeyManager:
    return KeyManager.load_or_create(tmp_path / "keys.json")


async def test_closing_the_handler_closes_its_network_session(keys: KeyManager) -> None:
    session = _Session()

    await LlmHandler(keys, client=session).close()

    assert session.closed


async def test_a_client_without_a_session_needs_no_closing(keys: KeyManager) -> None:
    await LlmHandler(keys, client=_NothingToClose()).close()
