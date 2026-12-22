"""Which CI jobs a pull request needs, from the paths it changes.

    python3 tools/ci_areas.py HEAD^1 HEAD >> "$GITHUB_OUTPUT"

prints `backend=true|false` and `frontend=true|false`. A path no rule names counts as backend,
so a new kind of file is checked until someone decides otherwise. Standard library only: it
runs before any dependency is installed.
"""

from __future__ import annotations

import fnmatch
import subprocess
import sys

BACKEND = "backend"
FRONTEND = "frontend"
AREAS = (BACKEND, FRONTEND)
# The first pattern that matches decides. Patterns use fnmatch, so "*" also covers subfolders.
RULES: tuple[tuple[str, frozenset[str]], ...] = (
    (".github/*", frozenset(AREAS)),
    # Generated from Python, committed for the UI: tests on both sides read them.
    ("crawler-ui/src/features/config/fixtures/*", frozenset(AREAS)),
    ("crawler-ui/src/features/config/explainers/fixtures/*", frozenset(AREAS)),
    ("crawler-ui/*", frozenset({FRONTEND})),
    ("DESIGN.md", frozenset({FRONTEND})),  # the source of the design tokens
    # Documents a backend test reads.
    ("docs/glossary.md", frozenset({BACKEND})),
    ("docs/crawl_messages.ts", frozenset({BACKEND})),
    ("docs/*", frozenset()),
    ("AGENTS.md", frozenset()),
    ("CHANGELOG.md", frozenset()),
    ("CLAUDE.md", frozenset()),
    ("CONTRIBUTING.md", frozenset()),
    ("README.md", frozenset()),
)


def areas_of(path: str) -> frozenset[str]:
    for pattern, areas in RULES:
        if fnmatch.fnmatchcase(path, pattern):
            return areas
    return frozenset({BACKEND})


def needed_areas(paths: list[str]) -> set[str]:
    return {area for path in paths for area in areas_of(path)}


def changed_paths(base: str, head: str) -> list[str]:
    """Paths that differ. A rename counts as its old and its new path."""
    diff = ["git", "diff", "--name-only", "--no-renames", "-z", base, head]
    output = subprocess.run(diff, capture_output=True, text=True, check=True).stdout
    return [path for path in output.split("\0") if path]


def main() -> int:
    base, head = sys.argv[1:]
    needed = needed_areas(changed_paths(base, head))
    for area in AREAS:
        print(f"{area}={str(area in needed).lower()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
