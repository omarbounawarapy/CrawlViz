"""Shrink-only guard for the mypy legacy list and the ruff per-file baseline.

Both baselines live in pyproject.toml. They record what was already wrong when a rule was
switched on; they may shrink but never grow. This script fails when:

* a module joins the mypy legacy list, or a code joins a ruff per-file entry, compared with
  the merge base with main (a file renamed by any commit since then, followed through later
  renames, is not growth);
* an entry is stale: the module is strict-clean without it, or ruff no longer reports that
  code in that file (stale entries would silently hide future violations);
* the tracked Python files hold more inline ``# noqa`` or ``# type: ignore`` comments in
  all than at the merge base.

Used by `make check-baselines` and CI. The pure functions take in-memory inputs so tests
can call them directly.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tempfile
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE_BRANCH = "main"
PYPROJECT = "pyproject.toml"
GLOB_CHARACTERS = "*?["
MYPY_ERROR_LINE = re.compile(r"^(?P<path>[^\s:]+\.py)(?::\d+)*: error")
# Directories on `mypy_path` in pyproject.toml whose files are named without the prefix:
# src/crawlviz/x.py is `crawlviz.x`, and tests/pins has no __init__.py so its files import
# each other by bare name.
MODULE_ROOTS = ("src/", "tests/pins/")
SUCCESS_OR_FINDINGS = (0, 1)


@dataclass(frozen=True)
class Baselines:
    """What pyproject.toml lists: mypy legacy modules and ruff codes per file or glob."""

    mypy_modules: frozenset[str]
    ruff_codes: dict[str, frozenset[str]]
    # Other ways to loosen the checks. Each may shrink but never grow, like the lists above.
    ruff_select: frozenset[str] = frozenset()
    ruff_ignore: frozenset[str] = frozenset()
    ruff_extend_per_file: dict[str, frozenset[str]] = field(default_factory=dict)
    mypy_relaxed: frozenset[tuple[str, str]] = frozenset()  # (module, option) in overrides
    mypy_files: frozenset[str] = frozenset()
    mypy_exclude: frozenset[str] = frozenset()


def _as_list(value: object) -> list[str]:
    if isinstance(value, str):
        return [value]
    return [str(item) for item in value] if isinstance(value, list) else []


def _parse_mypy_relaxed(overrides: list[dict[str, object]]) -> set[tuple[str, str]]:
    """(module, option) for every override option except the legacy `ignore_errors = true`."""
    relaxed: set[tuple[str, str]] = set()
    for override in overrides:
        for option, value in override.items():
            if option == "module" or (option == "ignore_errors" and value is True):
                continue
            relaxed.update((module, option) for module in _as_list(override.get("module")))
    return relaxed


def parse_baselines(pyproject_text: str) -> Baselines:
    tool = tomllib.loads(pyproject_text).get("tool", {})
    mypy = tool.get("mypy", {})
    overrides = mypy.get("overrides", [])
    modules: set[str] = set()
    for override in overrides:
        if override.get("ignore_errors") is True:
            modules.update(_as_list(override.get("module", [])))
    lint = tool.get("ruff", {}).get("lint", {})
    per_file = lint.get("per-file-ignores", {})
    extend_per_file = lint.get("extend-per-file-ignores", {})
    return Baselines(
        frozenset(modules),
        {path: frozenset(codes) for path, codes in per_file.items()},
        ruff_select=frozenset(lint.get("select", [])),
        ruff_ignore=frozenset(lint.get("ignore", [])),
        ruff_extend_per_file={path: frozenset(codes) for path, codes in extend_per_file.items()},
        mypy_relaxed=frozenset(_parse_mypy_relaxed(overrides)),
        mypy_files=frozenset(mypy.get("files", [])),
        mypy_exclude=frozenset(_as_list(mypy.get("exclude", []))),
    )


def _holds_python(path: Path) -> bool:
    """Whether a mypy files entry still has Python source; leftover caches or data do not count."""
    if path.is_file():
        return path.suffix == ".py"
    return path.is_dir() and any(path.rglob("*.py"))


def path_to_module(path: str) -> str:
    """The module name mypy gives a file: relative to the nearest `mypy_path` root."""
    for root in MODULE_ROOTS:
        if path.startswith(root):
            path = path.removeprefix(root)
            break
    return path.removesuffix(".py").replace("/", ".").removesuffix(".__init__")


def is_glob(key: str) -> bool:
    return any(character in key for character in GLOB_CHARACTERS)


def find_additions(base: Baselines, current: Baselines, renames: dict[str, str]) -> list[str]:
    """Entries in `current` that `base` did not have, after following `git mv` renames."""
    module_renames = {path_to_module(old): path_to_module(new) for old, new in renames.items()}
    expected_modules = {module_renames.get(module, module) for module in base.mypy_modules}
    problems = [
        f"mypy legacy list gained {module}"
        for module in sorted(current.mypy_modules - expected_modules)
    ]
    expected_ruff = {renames.get(path, path): codes for path, codes in base.ruff_codes.items()}
    for path, codes in sorted(current.ruff_codes.items()):
        problems.extend(
            f"ruff baseline gained {code} for {path}"
            for code in sorted(codes - expected_ruff.get(path, frozenset()))
        )
    problems.extend(_find_loosened_settings(base, current, module_renames, renames))
    return problems


def _find_loosened_settings(
    base: Baselines,
    current: Baselines,
    module_renames: dict[str, str],
    renames: dict[str, str],
) -> list[str]:
    """Rule sets that got weaker: fewer ruff rules, more ignores, relaxed mypy options."""
    problems = [
        f"ruff select lost {code}" for code in sorted(base.ruff_select - current.ruff_select)
    ]
    problems += [
        f"ruff ignore gained {code}" for code in sorted(current.ruff_ignore - base.ruff_ignore)
    ]
    expected_extend = {renames.get(p, p): c for p, c in base.ruff_extend_per_file.items()}
    for path, codes in sorted(current.ruff_extend_per_file.items()):
        problems.extend(
            f"ruff extend-per-file-ignores gained {code} for {path}"
            for code in sorted(codes - expected_extend.get(path, frozenset()))
        )
    expected_relaxed = {(module_renames.get(m, m), option) for m, option in base.mypy_relaxed}
    problems += [
        f"mypy override relaxes {option} for {module}"
        for module, option in sorted(current.mypy_relaxed - expected_relaxed)
    ]
    problems += [
        f"mypy exclude gained {pattern}"
        for pattern in sorted(current.mypy_exclude - base.mypy_exclude)
    ]
    problems += [
        f"mypy files dropped {entry}, which still holds Python files"
        for entry in sorted(base.mypy_files - current.mypy_files)
        if _holds_python(ROOT / entry)
    ]
    return problems


# An inline comment that silences ruff or mypy for one line.
SUPPRESSION_PATTERN = r"#\s*(noqa|type:\s*ignore)\b"


def parse_suppression_counts(grep_output: str, revision: str | None = None) -> dict[str, int]:
    """``{path: count}`` from ``git grep -c`` output, with or without a revision prefix."""
    prefix = f"{revision}:" if revision else ""
    counts: dict[str, int] = {}
    for line in grep_output.splitlines():
        path, _, count = line.removeprefix(prefix).rpartition(":")
        if path and count.isdigit():
            counts[path] = int(count)
    return counts


def find_more_suppressions(base: dict[str, int], current: dict[str, int]) -> list[str]:
    """A problem when there are more inline suppressions in all than at the base.

    The total is compared, not each file, so moving code between files is not growth.
    """
    base_total, current_total = sum(base.values()), sum(current.values())
    if current_total <= base_total:
        return []
    grown = ", ".join(
        f"{path} +{count - base.get(path, 0)}"
        for path, count in sorted(current.items())
        if count > base.get(path, 0)
    )
    return [
        f"inline noqa or type: ignore comments grew from {base_total} to {current_total} "
        f"({grown}); fix the finding instead of silencing it"
    ]


def collect_suppression_counts(revision: str | None = None) -> dict[str, int]:
    """Inline suppressions per tracked Python file, at `revision` or in the work tree."""
    args = ["grep", "-c", "-E", SUPPRESSION_PATTERN]
    if revision:
        args.append(revision)
    result = subprocess.run(
        ["git", *args, "--", "*.py"], cwd=ROOT, capture_output=True, text=True, check=False
    )
    if result.returncode not in SUCCESS_OR_FINDINGS:
        raise RuntimeError(f"git grep failed: {result.stderr.strip()}")
    return parse_suppression_counts(result.stdout, revision)


def find_stale_ruff(
    current: Baselines, violations: set[tuple[str, str]], existing_paths: set[str]
) -> list[str]:
    """Ruff entries for a file or code that is no longer violated. Globs are skipped."""
    problems = []
    for path, codes in sorted(current.ruff_codes.items()):
        if is_glob(path):
            continue
        if path not in existing_paths:
            problems.append(f"ruff baseline lists {path}, which does not exist")
            continue
        problems.extend(
            f"ruff baseline lists {code} for {path}, which no longer violates it"
            for code in sorted(codes)
            if (path, code) not in violations
        )
    return problems


def find_stale_mypy(current: Baselines, modules_with_errors: set[str]) -> list[str]:
    return [
        f"mypy legacy list names {module}, which is strict-clean or gone: remove it"
        for module in sorted(current.mypy_modules - modules_with_errors)
    ]


def parse_mypy_modules(output: str) -> set[str]:
    """Modules that have at least one error line in mypy's output."""
    modules = set()
    for line in output.splitlines():
        match = MYPY_ERROR_LINE.match(line)
        if match:
            modules.add(path_to_module(match.group("path")))
    return modules


# A file moved and edited across the branch can fall below git's default 50%.
# A strangler move keeps a shim at the old path, so the move reads as a copy, not a rename.
COPY_SIMILARITY = "-C40%"


def _git(*args: str) -> str:
    result = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout


def chain_renames(name_status_log: str) -> dict[str, str]:
    """Old path to final path, from `git log --name-status` lines in commit order.

    A file moved by `git mv` and split in a later commit no longer looks renamed in one
    base-to-HEAD diff, so renames are followed commit by commit and chained.
    """
    final: dict[str, str] = {}
    for line in name_status_log.splitlines():
        status, *paths = line.split("\t")
        if not status.startswith(("R", "C")) or len(paths) < len(("old", "new")):
            continue
        old, new = paths[0], paths[1]
        continued = [start for start, current in final.items() if current == old]
        for start in continued:
            final[start] = new
        if not continued:  # a path a later commit created is not a base path
            final[old] = new
    return {old: new for old, new in final.items() if old != new}


def read_renames(base_revision: str) -> dict[str, str]:
    """Old path to new path for every file renamed since the base, followed commit by commit."""
    log = _git(
        "log",
        "--reverse",
        "--format=",
        COPY_SIMILARITY,
        "--name-status",
        "--diff-filter=RC",
        f"{base_revision}..HEAD",
    )
    return chain_renames(log)


def _ruff_glob_override(globs: dict[str, frozenset[str]]) -> str:
    entries = []
    for key, codes in sorted(globs.items()):
        listed = ", ".join(json.dumps(code) for code in sorted(codes))
        entries.append(f"{json.dumps(key)} = [{listed}]")
    return "lint.per-file-ignores={" + ", ".join(entries) + "}"


def collect_ruff_violations(globs: dict[str, frozenset[str]]) -> set[tuple[str, str]]:
    """Every (path, code) ruff reports when only the glob ignores, not the baseline, apply."""
    result = subprocess.run(
        [
            "uv",
            "run",
            "ruff",
            "check",
            ".",
            "--output-format",
            "json",
            "--config",
            _ruff_glob_override(globs),
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode not in SUCCESS_OR_FINDINGS:
        raise SystemExit(f"ruff failed: {result.stderr.strip()}")
    return {
        (Path(item["filename"]).relative_to(ROOT).as_posix(), item["code"])
        for item in json.loads(result.stdout)
    }


def collect_mypy_modules_without_baseline() -> set[str]:
    """Modules with mypy errors when the legacy list is not applied."""
    text = (ROOT / PYPROJECT).read_text(encoding="utf-8")
    # Config and cache live outside the repo; mypy resolves `files` and `mypy_path` against cwd.
    with tempfile.TemporaryDirectory() as scratch:
        config = Path(scratch) / "mypy-without-baseline.toml"
        config.write_text(
            text.replace("ignore_errors = true", "ignore_errors = false"), encoding="utf-8"
        )
        result = subprocess.run(
            [
                "uv",
                "run",
                "mypy",
                "--config-file",
                str(config),
                "--cache-dir",
                str(Path(scratch) / "cache"),
            ],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
    if result.returncode not in SUCCESS_OR_FINDINGS:
        raise SystemExit(f"mypy failed: {result.stdout}{result.stderr}")
    return parse_mypy_modules(result.stdout)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default=BASE_BRANCH, help="branch to compare against")
    parser.add_argument("--skip-stale", action="store_true", help="only check for growth")
    args = parser.parse_args()

    current = parse_baselines((ROOT / PYPROJECT).read_text(encoding="utf-8"))
    base_revision = _git("merge-base", "HEAD", args.base).strip()
    base = parse_baselines(_git("show", f"{base_revision}:{PYPROJECT}"))
    problems: list[str] = []
    if base.mypy_modules or base.ruff_codes:
        problems = find_additions(base, current, read_renames(base_revision))
    else:
        print(f"check-baselines: {args.base} has no baselines yet; skipping the growth check")
    problems += find_more_suppressions(
        collect_suppression_counts(base_revision), collect_suppression_counts()
    )
    if not args.skip_stale:
        globs = {key: codes for key, codes in current.ruff_codes.items() if is_glob(key)}
        existing = {path for path in current.ruff_codes if (ROOT / path).exists()}
        problems += find_stale_ruff(current, collect_ruff_violations(globs), existing)
        problems += find_stale_mypy(current, collect_mypy_modules_without_baseline())
    for problem in problems:
        print(problem)
    if problems:
        print(f"check-baselines: {len(problems)} problem(s); baselines may only shrink")
        return 1
    checked = "did not grow" if args.skip_stale else "did not grow and have no stale entries"
    print(f"check-baselines: baselines {checked}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
