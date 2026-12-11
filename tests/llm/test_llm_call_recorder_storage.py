"""What `llm_calls.jsonl` may hold: no key, even cut in half; bounded text; owner-only file."""

import asyncio
import json
import stat
from collections.abc import Iterator
from pathlib import Path

import pytest

from crawlviz.llm import LLM_CALLS_FILE_NAME, LlmCallRecorder
from crawlviz.llm.call_recorder import MAX_STORED_ERROR_CHARS, MAX_STORED_TEXT_CHARS
from crawlviz.shared import clear_registered_secrets, register_secrets
from tests.llm.test_llm_call_recorder import make_record

KEY = "sk-live-0123456789abcdefghijklmnop"
OWNER_ONLY = 0o600
RECORDS_FROM_EACH = 20


@pytest.fixture(autouse=True)
def registered_key() -> Iterator[None]:
    register_secrets([KEY])
    yield
    clear_registered_secrets()


async def test_a_key_cut_in_half_by_the_text_cap_is_still_masked(tmp_path: Path) -> None:
    half = len(KEY) // 2
    reply = "x" * (MAX_STORED_TEXT_CHARS - half) + KEY + "y" * 100
    recorder = LlmCallRecorder(tmp_path / LLM_CALLS_FILE_NAME, store_text=True)

    stored = await recorder.record(make_record(raw_reply=reply))

    assert stored.raw_reply is not None
    assert KEY[:half] not in stored.raw_reply
    assert KEY[:half] not in (tmp_path / LLM_CALLS_FILE_NAME).read_text()


async def test_a_long_error_is_cut(tmp_path: Path) -> None:
    recorder = LlmCallRecorder(None)
    stored = await recorder.record(
        make_record(outcome="http_error", error="e" * (MAX_STORED_ERROR_CHARS * 2))
    )
    assert stored.error is not None and len(stored.error) < MAX_STORED_ERROR_CHARS * 2


async def test_the_call_file_is_readable_by_its_owner_only(tmp_path: Path) -> None:
    path = tmp_path / LLM_CALLS_FILE_NAME
    await LlmCallRecorder(path).record(make_record())
    assert stat.S_IMODE(path.stat().st_mode) == OWNER_ONLY


async def test_two_recorders_on_one_file_keep_every_line_whole(tmp_path: Path) -> None:
    path = tmp_path / LLM_CALLS_FILE_NAME
    first, second = LlmCallRecorder(path), LlmCallRecorder(path)

    await asyncio.gather(
        *(
            recorder.record(make_record())
            for _ in range(RECORDS_FROM_EACH)
            for recorder in (first, second)
        )
    )

    lines = path.read_text().splitlines()
    assert len(lines) == 2 * RECORDS_FROM_EACH
    assert all(json.loads(line)["outcome"] == "ok" for line in lines)
