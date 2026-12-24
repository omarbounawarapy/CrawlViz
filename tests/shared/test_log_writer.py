"""The session log writer keeps its console copy out of stdout."""

import asyncio
from pathlib import Path

import pytest

from crawlviz.shared import LogWriter


def test_the_crawl_trace_stays_out_of_the_output(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], caplog: pytest.LogCaptureFixture
) -> None:
    async def write() -> None:
        writer = LogWriter(str(tmp_path / "trace"))
        await writer.create_log_file()
        await writer.write_log("[REQ] START")
        await writer.close_file()

    with caplog.at_level("INFO", logger="crawlviz.trace"):
        asyncio.run(write())

    assert capsys.readouterr().out == ""
    assert "[REQ] START" in caplog.text
