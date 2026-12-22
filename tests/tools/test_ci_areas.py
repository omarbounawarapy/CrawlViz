"""Which CI jobs a set of changed paths needs (tools/ci_areas.py)."""

import subprocess
from pathlib import Path

import pytest

from tools.ci_areas import BACKEND, FRONTEND, RULES, needed_areas

REPO_ROOT = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize(
    ("paths", "needed"),
    [
        (["src/crawlviz/api/run.py"], {BACKEND}),
        (["uv.lock"], {BACKEND}),
        (["prompts/link_scoring.md"], {BACKEND}),
        (["templates/isi.json"], {BACKEND}),
        (["a-new-folder/file.xyz"], {BACKEND}),
        (["crawler-ui/src/App.jsx"], {FRONTEND}),
        (["crawler-ui/package-lock.json"], {FRONTEND}),
        (["DESIGN.md"], {FRONTEND}),
        (["crawler-ui/src/features/config/fixtures/schema.json"], {BACKEND, FRONTEND}),
        ([".github/workflows/ci.yml"], {BACKEND, FRONTEND}),
        (["docs/08-developer-guide.md", "README.md"], set()),
        (["docs/crawl_messages.ts"], {BACKEND}),
        (["docs/glossary.md"], {BACKEND}),
        (["README.md", "crawler-ui/src/App.jsx", "tests/conftest.py"], {BACKEND, FRONTEND}),
        ([], set()),
    ],
)
def test_changed_paths_need_these_areas(paths: list[str], needed: set[str]) -> None:
    assert needed_areas(paths) == needed


def test_every_rule_names_paths_that_exist() -> None:
    for pattern, _areas in RULES:
        found = subprocess.run(
            ["git", "ls-files", pattern], cwd=REPO_ROOT, capture_output=True, text=True, check=True
        )
        assert found.stdout, pattern
