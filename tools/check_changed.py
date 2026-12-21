"""Fast checks for the files a branch changed: lint, types and the fast tests that cover them.

Used by `make check-changed`. "Changed" means anything that differs from the merge
base with main: committed, staged, unstaged or untracked.
The full suite still runs in `make check` and in CI.
"""

from __future__ import annotations

import argparse
import ast
import fnmatch
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UI_DIR = ROOT / "crawler-ui"
UI_SOURCE_DIR = "src"
BASE_BRANCH = "main"
# The folder the installed package is imported from (pyproject puts it on the path).
SOURCE_ROOT = "src"
PYTHON_SUFFIXES = {".py"}
# Linters and tests run with the interpreter that runs this tool (`make` starts it with
# `uv run`), so a worktree never falls back to the system Python through a second `uv run`.
PYTHON_M = [sys.executable, "-m"]
PYTEST_NO_TESTS_COLLECTED = 5
RENAME_OR_COPY_STATUSES = "RC"
# A change to any of these can alter the result for every Python file, so the whole
# Python side is checked instead of only the changed files.
PYTHON_TOOLING_FILES = {
    "pyproject.toml",
    "pytest.ini",
    "uv.lock",
    "Makefile",
    ".github/workflows/ci.yml",
}
# Files that can change scores, visit order or prompts. A change to one also runs the
# behaviour pins and the method guards. Patterns use fnmatch, so "**" covers subfolders.
METHOD_FILES = (
    "src/crawlviz/config/blueprint_schema.py",
    "src/crawlviz/crawl/crawler.py",
    "src/crawlviz/crawl/event_broker.py",
    "src/crawlviz/crawl/stages.py",
    "src/crawlviz/crawl/ui_layer.py",
    "src/crawlviz/scoring/score_stage.py",
    "src/crawlviz/priority/prioritize_stage.py",
    "src/crawlviz/fetch/fetch_stage.py",
    "src/crawlviz/shared/frontier_queue.py",
    "src/crawlviz/fetch/retry_stage.py",
    "src/crawlviz/crawl/stop_controller.py",
    "src/crawlviz/nlp/nlp_service.py",
    "src/crawlviz/nlp/space_bootstrap.py",
    "src/crawlviz/scoring/scoring_service.py",
    "src/crawlviz/scoring/results_mapper.py",
    "src/crawlviz/llm/prompts.py",
    "prompts/**",
    "src/crawlviz/priority/**",
    "src/crawlviz/scoring/**",
    "src/crawlviz/nlp/**",
    # The frozen-graph benchmark: judges, labeller, runner and analysis.
    "src/crawlviz/benchmark/**",
)
UI_SUFFIXES = {".js", ".jsx", ".ts", ".tsx"}


def _git(*args: str) -> str:
    result = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=False)
    return result.stdout


def _git_paths(*args: str) -> list[str]:
    """NUL-separated output of a command run with `-z`, so odd file names stay whole."""
    return [entry for entry in _git(*args).split("\0") if entry]


def _changed_names(*diff_args: str) -> set[str]:
    """Paths in a diff, including deleted files and the old side of renames."""
    tokens = iter(_git_paths("diff", "-M", "-z", "--name-status", *diff_args))
    names: set[str] = set()
    for status in tokens:
        paths_in_entry = 2 if status[0] in RENAME_OR_COPY_STATUSES else 1
        names.update(next(tokens) for _ in range(paths_in_entry))
    return names


def changed_files(base: str) -> list[Path]:
    """Changed paths. Deleted and renamed-away files stay in, so their importers and
    the checks for tooling and UI files still run."""
    merge_base = _git("merge-base", "HEAD", base).split()
    if not merge_base:
        raise SystemExit(
            f"check-changed: no merge base between HEAD and '{base}'; "
            "committed changes cannot be listed (fetch it, or pass --base)"
        )
    names = _changed_names(merge_base[0])
    names.update(_changed_names())
    names.update(_changed_names("--cached"))
    names.update(_git_paths("ls-files", "-z", "--others", "--exclude-standard"))
    kept = {name for name in names if (ROOT / name).is_file() or not (ROOT / name).exists()}
    return sorted(ROOT / name for name in kept)


def import_parts(relative: Path) -> tuple[str, ...]:
    """The folders of `relative` as an import sees them: `src/` is on the path, so it drops."""
    parts = relative.parts
    return parts[1:] if parts[:1] == (SOURCE_ROOT,) else parts


def dotted_name(path: Path) -> str:
    """The name `path` is imported by, packages by their `__init__`."""
    parts = import_parts(path.relative_to(ROOT).with_suffix(""))
    return ".".join(parts).removesuffix(".__init__")


def python_modules() -> dict[str, Path]:
    """Dotted module name to file for every tracked or new Python file, packages by `__init__`."""
    names = _git_paths("ls-files", "-z", "--cached", "--others", "--exclude-standard", "*.py")
    return {dotted_name(ROOT / name): ROOT / name for name in names if (ROOT / name).is_file()}


def _import_candidates(node: ast.AST, directory: tuple[str, ...]) -> set[str]:
    """Dotted names an import statement may refer to, including bare sibling imports."""
    if isinstance(node, ast.Import):
        names = [alias.name for alias in node.names]
    elif isinstance(node, ast.ImportFrom) and node.level:
        keep = len(directory) - (node.level - 1)
        prefix = ".".join(directory[:keep])
        module = ".".join(part for part in (prefix, node.module) if part)
        return {module, *(f"{module}.{alias.name}" for alias in node.names)}
    elif isinstance(node, ast.ImportFrom):
        module = node.module or ""
        names = [module, *(f"{module}.{alias.name}" for alias in node.names)]
    else:
        return set()
    # pytest puts a test directory on sys.path, so `import sibling` works without a package.
    return {*names, *(f"{'.'.join(directory)}.{name}" for name in names)}


def import_names_of(path: Path) -> set[str]:
    """Dotted names `path` may import. Importing a.b.c also runs a and a.b, so those count."""
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (SyntaxError, UnicodeDecodeError):
        return set()
    directory = import_parts(path.relative_to(ROOT).parent)
    names: set[str] = set()
    for node in ast.walk(tree):
        for dotted in _import_candidates(node, directory):
            parts = dotted.split(".")
            names.update(".".join(parts[:end]) for end in range(1, len(parts) + 1))
    return names


def repo_files_named(path: Path, names: set[str], modules: dict[str, Path]) -> set[Path]:
    """Repo files among `names`, the dotted names `path` may import (never `path` itself)."""
    found = {modules[name] for name in names if name in modules}
    found.discard(path)
    return found


def imports_of(path: Path, modules: dict[str, Path]) -> set[Path]:
    """Repo files that `path` imports."""
    return repo_files_named(path, import_names_of(path), modules)


def python_tests_for(sources: list[Path]) -> list[Path]:
    """Test files that are changed, or import (transitively) a changed file.

    Static imports only: a module loaded through importlib or a string is not followed.
    A changed conftest.py selects every test beneath its directory.
    """
    modules = python_modules()
    names_by_path = {path: import_names_of(path) for path in modules.values()}  # parsed once
    importers: dict[Path, set[Path]] = {}
    for path, names in names_by_path.items():
        for imported in repo_files_named(path, names, modules):
            importers.setdefault(imported, set()).add(path)
    reached: set[Path] = set()
    pending = list(sources)
    # A deleted or renamed-away file is in no module index: find its importers by name.
    removed = {
        dotted_name(source) for source in sources if source.suffix == ".py" and not source.exists()
    }
    if removed:
        pending.extend(path for path, names in names_by_path.items() if removed & names)
    while pending:
        current = pending.pop()
        if current not in reached:
            reached.add(current)
            pending.extend(importers.get(current, ()))
    conftest_dirs = [source.parent for source in sources if source.name == "conftest.py"]
    return sorted(
        path
        for path in modules.values()
        if path.name.startswith("test_")
        and "tests" in path.relative_to(ROOT).parts
        and (path in reached or any(directory in path.parents for directory in conftest_dirs))
    )


def run(command: list[str], cwd: Path, accepted: tuple[int, ...] = (0,)) -> bool:
    print("$", " ".join(command), flush=True)
    return subprocess.run(command, cwd=cwd, check=False).returncode in accepted


def is_method_file(relative: str) -> bool:
    return any(fnmatch.fnmatchcase(relative, pattern) for pattern in METHOD_FILES)


def touches_method(files: list[Path]) -> bool:
    """True when a changed file can alter scores or visit order (the method files)."""
    return any(is_method_file(path.relative_to(ROOT).as_posix()) for path in files)


def check_python(python_files: list[Path], tooling_changed: bool) -> bool:
    # Deleted files have nothing to lint, but they still trigger mypy and their importers.
    relative = [str(path.relative_to(ROOT)) for path in python_files if path.exists()]
    ok = True
    if relative or tooling_changed:
        targets = [] if tooling_changed else relative
        ok = run([*PYTHON_M, "ruff", "check", *targets], ROOT)
        # make lint checks the format too; checking it here catches a format diff before commit.
        ok &= run([*PYTHON_M, "ruff", "format", "--check", *targets], ROOT)
    # mypy follows imports, so a change anywhere can break another module: always whole.
    ok &= run([*PYTHON_M, "mypy"], ROOT)
    tests = [] if tooling_changed else python_tests_for(python_files)
    if tests or tooling_changed:
        # Slow tests run in `make check` and CI; this run stays quick.
        # Exit code 5 means every selected test was slow, which is not a failure.
        selected = [str(t.relative_to(ROOT)) for t in tests]
        ok &= run(
            [*PYTHON_M, "pytest", "-q", "-m", "not slow", *selected],
            ROOT,
            accepted=(0, PYTEST_NO_TESTS_COLLECTED),
        )
    return ok


def check_ui(ui_files: list[Path]) -> bool:
    existing = [str(path.relative_to(UI_DIR)) for path in ui_files if path.exists()]
    # A deleted file cannot be linted, but its importers can break: lint the whole source tree.
    relative = existing if len(existing) == len(ui_files) else [UI_SOURCE_DIR]
    ok = run(["npx", "eslint", *relative], UI_DIR)
    ok &= run(["npx", "vitest", "related", "--run", "--passWithNoTests", *existing], UI_DIR)
    return ok


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default=BASE_BRANCH)
    args = parser.parse_args()

    files = changed_files(args.base)
    python_files = [path for path in files if path.suffix in PYTHON_SUFFIXES]
    ui_files = [
        path
        for path in files
        if path.suffix in UI_SUFFIXES
        and UI_DIR in path.parents
        and "node_modules" not in path.parts
    ]
    tooling_changed = any(
        path.relative_to(ROOT).as_posix() in PYTHON_TOOLING_FILES for path in files
    )
    method_changed = touches_method(files)
    if not (python_files or ui_files or tooling_changed or method_changed):
        print("check-changed: no Python or UI source changes")
        return 0

    ok = True
    if python_files or tooling_changed:
        ok &= check_python(python_files, tooling_changed)
    if method_changed:
        # The method guards must hold even when slow: no `not slow` filter here.
        ok &= run(
            [*PYTHON_M, "pytest", "-q", "-m", "pins or method_guard"],
            ROOT,
            accepted=(0, PYTEST_NO_TESTS_COLLECTED),
        )
    if ui_files:
        ok &= check_ui(ui_files)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
