"""GET /api/v2/ui-config gives the UI its starting values, and no secrets."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import ui_config
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths
from crawlviz.contracts import WIRE_PROTOCOL
from crawlviz.scoring import SCORE_DISPLAY_FACTORS


@pytest.fixture
def paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> RuntimePaths:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(ui_config, "default_runtime_paths", lambda: paths)
    return paths


def _get(offline: bool, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(ui_config, "is_offline", lambda: offline)
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(ui_config.router)
    return TestClient(app, raise_server_exceptions=False)


def test_ui_config_names_version_protocol_stream_mode_and_scales(
    paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch
) -> None:
    paths.settings_file.write_text('{"observability": {"ui_port": 9123}}', encoding="utf-8")
    body = _get(True, monkeypatch).get("/api/v2/ui-config").json()
    assert body["protocol"] == WIRE_PROTOCOL
    assert body["app_version"]
    assert body["crawl_stream_url"] == "ws://localhost:9123"
    assert body["mode"] == {
        "mode": "offline",
        "provider": None,
        "model": None,
        "calls_network": False,
    }
    assert body["score_scales"] == SCORE_DISPLAY_FACTORS


def test_live_mode_calls_the_network(paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch) -> None:
    body = _get(False, monkeypatch).get("/api/v2/ui-config").json()
    assert (body["mode"]["mode"], body["mode"]["calls_network"]) == ("live", True)


def test_damaged_settings_are_reported_with_a_code(
    paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch
) -> None:
    paths.settings_file.write_text("{", encoding="utf-8")
    response = _get(True, monkeypatch).get("/api/v2/ui-config")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "settings_file_unreadable"


def test_the_reply_holds_no_path_or_key(
    paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch
) -> None:
    text = _get(True, monkeypatch).get("/api/v2/ui-config").text
    assert str(paths.settings_file.parent) not in text
    assert "key" not in text.lower()

