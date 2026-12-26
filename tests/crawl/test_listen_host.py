"""CRAWLVIZ_LISTEN_HOST decides what both servers listen on; the browser's address stays local."""

import subprocess
import sys

import pytest

SHOW_HOSTS = (
    "from crawlviz.app.cli import DEFAULT_HOST; "
    "from crawlviz.crawl.ui_layer import GATEWAY_HOST, crawl_stream_url; "
    "print(DEFAULT_HOST, GATEWAY_HOST, crawl_stream_url(8765))"
)


@pytest.mark.parametrize(
    "asked, shown",
    [
        (None, "127.0.0.1 localhost ws://localhost:8765"),
        ("", "127.0.0.1 localhost ws://localhost:8765"),
        ("0.0.0.0", "0.0.0.0 0.0.0.0 ws://localhost:8765"),
    ],
)
def test_both_servers_listen_locally_unless_told_otherwise(
    monkeypatch: pytest.MonkeyPatch, asked: str | None, shown: str
) -> None:
    if asked is None:
        monkeypatch.delenv("CRAWLVIZ_LISTEN_HOST", raising=False)
    else:
        monkeypatch.setenv("CRAWLVIZ_LISTEN_HOST", asked)

    # A fresh interpreter: the setting is read when the package is imported.
    run = subprocess.run(
        [sys.executable, "-c", SHOW_HOSTS], capture_output=True, text=True, check=True, timeout=60
    )

    assert run.stdout.strip() == shown
