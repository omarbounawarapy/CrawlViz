"""Which key a call gets, and how long it waits for one."""

import asyncio
import json
import time
from pathlib import Path

import pytest

from crawlviz.llm import KeyManager

PROVIDER = "groq"
KEYS = ["dummy-key-0001", "dummy-key-0002", "dummy-key-0003"]
COOLDOWN_SECONDS = 0.2


@pytest.fixture
def keys_file(tmp_path: Path) -> Path:
    path = tmp_path / "keys.json"
    path.write_text(json.dumps({PROVIDER: KEYS}), encoding="utf-8")
    path.chmod(0o600)
    return path


async def test_without_a_cooldown_the_keys_take_turns_at_once(keys_file: Path) -> None:
    keys = KeyManager(keys_file)
    started = time.monotonic()

    assert [await keys.next_key(PROVIDER) for _ in range(4)] == [*KEYS, KEYS[0]]
    assert time.monotonic() - started < COOLDOWN_SECONDS


async def test_a_key_is_not_used_again_before_its_cooldown(keys_file: Path) -> None:
    keys = KeyManager(keys_file, cooldown=COOLDOWN_SECONDS)
    used: dict[str, list[float]] = {}

    async def take() -> None:
        key = await keys.next_key(PROVIDER)
        assert key is not None
        used.setdefault(key, []).append(time.monotonic())

    await asyncio.gather(*(take() for _ in range(6)))

    assert {key: len(times) for key, times in used.items()} == dict.fromkeys(KEYS, 2)
    for first, second in used.values():
        assert second - first >= COOLDOWN_SECONDS * 0.95  # the clock and the timer differ a little


async def test_a_key_listed_twice_does_not_hold_up_the_others(keys_file: Path) -> None:
    keys_file.write_text(json.dumps({PROVIDER: [KEYS[0], *KEYS]}), encoding="utf-8")
    keys = KeyManager(keys_file)
    assert {await keys.next_key(PROVIDER) for _ in range(4)} == set(KEYS)


async def test_a_provider_without_keys_has_no_next_key(keys_file: Path) -> None:
    assert await KeyManager(keys_file).next_key("openai") is None
