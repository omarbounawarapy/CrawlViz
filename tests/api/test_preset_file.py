"""presets.json is a versioned file: saves stamp it, old files load, newer files are refused."""

import json
import os
import stat
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import crawlviz.api.config as config_routes
from crawlviz.api import config_presets, config_support
from crawlviz.api.config_presets import PRESETS_FILE_MODE
from crawlviz.config import RuntimePaths
from tests.shared.overlapping_writers import run_overlapping

PRESET_VALUES = {"fetch": {"min_delay": 4.0}}


@pytest.fixture
def paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> RuntimePaths:
    runtime_paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(config_support, "default_runtime_paths", lambda: runtime_paths)
    runtime_paths.settings_file.parent.mkdir(parents=True, exist_ok=True)
    return runtime_paths


@pytest.fixture
def client(paths: RuntimePaths) -> TestClient:
    app = FastAPI()
    app.include_router(config_routes.router)
    return TestClient(app)


def _presets_file(paths: RuntimePaths) -> Path:
    return paths.settings_file.with_name("presets.json")


def test_saved_presets_are_nested_under_one_key_with_the_version(
    client: TestClient, paths: RuntimePaths
) -> None:
    assert client.put("/config/presets/mine", json={"values": PRESET_VALUES}).status_code == 200
    stored = json.loads(_presets_file(paths).read_text(encoding="utf-8"))
    assert stored == {"schema_version": 2, "presets": {"mine": PRESET_VALUES}}


def test_an_unversioned_presets_file_still_lists_its_presets(
    client: TestClient, paths: RuntimePaths
) -> None:
    _presets_file(paths).write_text(json.dumps({"mine": PRESET_VALUES}), encoding="utf-8")
    assert client.get("/config/presets").json()["user"] == {"mine": PRESET_VALUES}


def test_saving_next_to_an_unversioned_preset_keeps_it(
    client: TestClient, paths: RuntimePaths
) -> None:
    _presets_file(paths).write_text(json.dumps({"old": PRESET_VALUES}), encoding="utf-8")
    client.put("/config/presets/new", json={"values": {"fetch": {"min_delay": 5.0}}})
    stored = json.loads(_presets_file(paths).read_text(encoding="utf-8"))
    assert set(stored["presets"]) == {"old", "new"}


def test_deleting_a_preset_rewrites_the_versioned_file(
    client: TestClient, paths: RuntimePaths
) -> None:
    client.put("/config/presets/mine", json={"values": PRESET_VALUES})
    assert client.delete("/config/presets/mine").status_code == 200
    stored = json.loads(_presets_file(paths).read_text(encoding="utf-8"))
    assert stored == {"schema_version": 2, "presets": {}}


def test_a_newer_presets_file_is_refused_and_left_alone(
    client: TestClient, paths: RuntimePaths
) -> None:
    text = json.dumps({"schema_version": 99, "presets": {}})
    _presets_file(paths).write_text(text, encoding="utf-8")
    listed = client.get("/config/presets")
    assert listed.status_code == 500
    assert "Update CrawlViz" in listed.json()["detail"]
    saved = client.put("/config/presets/mine", json={"values": PRESET_VALUES})
    assert saved.status_code == 500
    assert _presets_file(paths).read_text(encoding="utf-8") == text


def test_a_presets_file_with_the_wrong_shape_is_refused_with_advice(
    client: TestClient, paths: RuntimePaths
) -> None:
    _presets_file(paths).write_text('{"schema_version": 1, "presets": [1]}', encoding="utf-8")
    response = client.get("/config/presets")
    assert response.status_code == 500
    assert "delete the file" in response.json()["detail"]


@pytest.mark.parametrize("damaged", ["{oops", "[1, 2]", "", "\u0000"])
def test_a_damaged_presets_file_is_refused_with_advice(
    client: TestClient, paths: RuntimePaths, damaged: str
) -> None:
    _presets_file(paths).write_text(damaged, encoding="utf-8")
    response = client.get("/config/presets")
    assert response.status_code == 500
    detail = response.json()["detail"]
    assert str(_presets_file(paths)) in detail
    assert "delete the file" in detail


@pytest.mark.parametrize("damaged", ["{oops", "[1, 2]"])
def test_saving_or_deleting_next_to_a_damaged_presets_file_leaves_it_alone(
    client: TestClient, paths: RuntimePaths, damaged: str
) -> None:
    _presets_file(paths).write_text(damaged, encoding="utf-8")
    saved = client.put("/config/presets/mine", json={"values": PRESET_VALUES})
    removed = client.delete("/config/presets/mine")
    assert saved.status_code == 500
    assert removed.status_code == 500
    assert _presets_file(paths).read_text(encoding="utf-8") == damaged


FAKE_KEY = "FAKEKEY-0123456789"


def test_a_saved_preset_with_a_key_in_an_endpoint_is_cleaned_before_it_is_listed(
    client: TestClient, paths: RuntimePaths
) -> None:
    leaky = {"providers": {"endpoints": {"openai": f"https://api.example/v1?key={FAKE_KEY}"}}}
    _presets_file(paths).write_text(
        json.dumps({"schema_version": 2, "presets": {"old": leaky}}), encoding="utf-8"
    )

    listed = client.get("/config/presets")

    assert FAKE_KEY not in listed.text
    assert listed.json()["user"]["old"]["providers"]["endpoints"]["openai"] == (
        "https://api.example/v1"
    )
    assert FAKE_KEY not in _presets_file(paths).read_text(encoding="utf-8")


@pytest.mark.skipif(os.name == "nt", reason="POSIX file modes")
def test_the_saved_presets_file_is_owner_only(client: TestClient, paths: RuntimePaths) -> None:
    client.put("/config/presets/mine", json={"values": PRESET_VALUES})
    assert stat.S_IMODE(_presets_file(paths).stat().st_mode) == PRESETS_FILE_MODE


@pytest.mark.skipif(os.name == "nt", reason="POSIX file modes")
def test_deleting_a_preset_keeps_the_file_owner_only(
    client: TestClient, paths: RuntimePaths
) -> None:
    client.put("/config/presets/mine", json={"values": PRESET_VALUES})
    client.delete("/config/presets/mine")
    assert stat.S_IMODE(_presets_file(paths).stat().st_mode) == PRESETS_FILE_MODE


def test_two_presets_saved_at_once_are_both_kept(
    client: TestClient, paths: RuntimePaths, monkeypatch: pytest.MonkeyPatch
) -> None:
    # FastAPI builds its route list during the first request, without a lock. The server routes on
    # one thread, but two test threads would share the first request and one could get a 404.
    client.get("/config/presets")
    run_overlapping(
        monkeypatch,
        config_presets,
        "_read_presets",
        [
            lambda: client.put("/config/presets/one", json={"values": PRESET_VALUES}),
            lambda: client.put("/config/presets/two", json={"values": PRESET_VALUES}),
        ],
    )
    monkeypatch.undo()
    saved = json.loads(_presets_file(paths).read_text(encoding="utf-8"))["presets"]
    assert set(saved) == {"one", "two"}


def test_an_exported_preset_comes_back_under_a_name_that_is_free(
    client: TestClient, paths: RuntimePaths
) -> None:
    client.put("/config/presets/mine", json={"values": PRESET_VALUES})
    exported = client.get("/config/presets/mine/export").json()
    assert exported == {"schema_version": 2, "presets": {"mine": PRESET_VALUES}}

    names = [client.post("/config/presets/import", json=exported).json() for _ in range(2)]
    builtin = client.get("/config/presets/polite/export").json()
    names.append(client.post("/config/presets/import", json=builtin).json())

    assert [reply["imported"] for reply in names] == [["mine 2"], ["mine 3"], ["polite 2"]]
    saved = json.loads(_presets_file(paths).read_text(encoding="utf-8"))["presets"]
    assert saved["mine"] == saved["mine 2"] == saved["mine 3"] == PRESET_VALUES


@pytest.mark.parametrize(
    "document",
    [
        {"fetch": {"min_delay": 4.0}},
        {"schema_version": 99, "presets": {"mine": PRESET_VALUES}},
        {"schema_version": 2, "presets": {"mine": {"fetch": {"min_delay": -1}}}},
        {"schema_version": 2, "presets": {"../mine": PRESET_VALUES}},
        {"schema_version": 2, "presets": {"mine": [1]}},
    ],
)
def test_a_file_without_usable_presets_is_refused_and_saves_nothing(
    client: TestClient, paths: RuntimePaths, document: dict[str, object]
) -> None:
    assert client.post("/config/presets/import", json=document).status_code == 422
    assert not _presets_file(paths).exists()
