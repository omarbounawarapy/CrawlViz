"""CRAWLVIZ_DATA_DIR moves everything CrawlViz writes; the bundled blueprints come along once."""

import json
import subprocess
import sys
from dataclasses import fields
from pathlib import Path

import pytest

from crawlviz.config import RuntimePaths, prepare_templates_dir

SHOW_PATHS = (
    "import json; from dataclasses import asdict; "
    "from crawlviz.config import default_runtime_paths; "
    "print(json.dumps({k: str(v) for k, v in asdict(default_runtime_paths()).items()}))"
)


def test_every_path_moves_with_the_data_folder(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CRAWLVIZ_DATA_DIR", str(tmp_path))

    # A fresh interpreter: the setting is read when the package is imported.
    run = subprocess.run(
        [sys.executable, "-c", SHOW_PATHS], capture_output=True, text=True, check=True, timeout=60
    )

    paths = json.loads(run.stdout)
    assert set(paths) == {field.name for field in fields(RuntimePaths)}
    assert all(Path(path).is_relative_to(tmp_path) for path in paths.values()), paths


def test_a_new_folder_starts_with_the_bundled_blueprints(tmp_path: Path) -> None:
    bundled = tmp_path / "bundled"
    bundled.mkdir()
    (bundled / "isi.json").write_text("{}")
    mine = tmp_path / "data" / "templates"

    prepare_templates_dir(mine, bundled)
    assert [file.name for file in mine.iterdir()] == ["isi.json"]

    (mine / "isi.json").unlink()
    prepare_templates_dir(mine, bundled)
    assert list(mine.iterdir()) == []  # a deleted blueprint stays deleted
