import logging

import pytest

from crawlviz.shared.trace_emitter import TraceEmitter


class _NoBroker:
    async def emit(self, event: object) -> None:
        return None


def test_unknown_trace_mode_is_reported_and_keeps_every_event(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("TRACE_MODE", "sometimes")

    with caplog.at_level(logging.WARNING):
        emitter = TraceEmitter.from_env(_NoBroker())

    assert emitter.mode == "full"
    assert "TRACE_MODE 'sometimes' is not known" in caplog.text


def test_known_trace_mode_is_used(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TRACE_MODE", "Minimal")

    assert TraceEmitter.from_env(_NoBroker()).mode == "minimal"
