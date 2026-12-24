"""Paths under a temporary folder never lead back into the project."""

from dataclasses import asdict
from pathlib import Path

from crawlviz.config import RuntimePaths


def test_every_path_is_inside_the_given_folder(tmp_path: Path) -> None:
    outside = {
        name: path
        for name, path in asdict(RuntimePaths.under(tmp_path)).items()
        if not Path(path).is_relative_to(tmp_path)
    }

    assert outside == {}
