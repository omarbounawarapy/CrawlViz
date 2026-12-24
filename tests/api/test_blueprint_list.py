"""GET /api/v2/blueprints lists each blueprint file by name and topic."""

import json
from pathlib import Path

import pytest

from crawlviz.api import blueprints


def test_each_file_is_listed_with_its_topic(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(blueprints, "TEMPLATES_DIR", str(tmp_path))
    (tmp_path / "demo.json").write_text(json.dumps({"target_topic": " Tides "}), encoding="utf-8")
    (tmp_path / "empty.json").write_text(json.dumps({"target_topic": ""}), encoding="utf-8")
    (tmp_path / "torn.json").write_text("{", encoding="utf-8")
    (tmp_path / "notes.txt").write_text("not a blueprint", encoding="utf-8")

    listed = blueprints.fetch_blueprints().blueprints

    assert [(entry.file, entry.name, entry.topic) for entry in listed] == [
        ("demo.json", "demo", "Tides"),
        ("empty.json", "empty", None),
        ("torn.json", "torn", None),
    ]
