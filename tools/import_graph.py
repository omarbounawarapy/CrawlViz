"""Which repo files depend on which, read from the import statements without running anything.

`tools/check_changed.py` uses it to pick the tests that cover a change.
"""

from __future__ import annotations

import ast
import subprocess
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import NamedTuple

# The folder the installed package is imported from (pyproject puts it on the path).
SOURCE_ROOT = "src"


def git_output(root: Path, *args: str) -> str:
    result = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=False)
    return result.stdout


def git_paths(root: Path, *args: str) -> list[str]:
    """NUL-separated output of a command run with `-z`, so odd file names stay whole."""
    return [entry for entry in git_output(root, *args).split("\0") if entry]


def import_parts(relative: Path) -> tuple[str, ...]:
    """The folders of `relative` as an import sees them: `src/` is on the path, so it drops."""
    parts = relative.parts
    return parts[1:] if parts[:1] == (SOURCE_ROOT,) else parts


def dotted_name(root: Path, path: Path) -> str:
    """The name `path` is imported by, packages by their `__init__`."""
    parts = import_parts(path.relative_to(root).with_suffix(""))
    return ".".join(parts).removesuffix(".__init__")


def python_modules(root: Path) -> dict[str, Path]:
    """Dotted module name to file for every tracked or new Python file, packages by `__init__`."""
    names = git_paths(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "*.py")
    return {
        dotted_name(root, root / name): root / name for name in names if (root / name).is_file()
    }


class ImportRequest(NamedTuple):
    """One thing an import statement asks for: a name in a module, or the module itself."""

    module: str
    name: str | None = None


@dataclass(frozen=True)
class FileImports:
    """What one file imports, and which of its own names only pass another module's name on."""

    requests: frozenset[ImportRequest] = frozenset()
    re_exports: dict[str, frozenset[ImportRequest]] = field(default_factory=dict)

    def dotted_names(self) -> set[str]:
        """Every dotted name the imports may refer to. Importing a.b.c also runs a and a.b."""
        names: set[str] = set()
        for module, name in self.requests:
            parts = [*module.split("."), *([name] if name else [])]
            names.update(".".join(parts[:end]) for end in range(1, len(parts) + 1))
        return names


def _import_requests(node: ast.AST, directory: tuple[str, ...]) -> set[ImportRequest]:
    """What an import statement may refer to, including bare sibling imports."""
    if isinstance(node, ast.Import):
        requests = {ImportRequest(alias.name) for alias in node.names}
    elif isinstance(node, ast.ImportFrom) and node.level:
        keep = len(directory) - (node.level - 1)
        module = ".".join([*directory[:keep], *([node.module] if node.module else [])])
        return {ImportRequest(module, alias.name) for alias in node.names}
    elif isinstance(node, ast.ImportFrom):
        requests = {ImportRequest(node.module or "", alias.name) for alias in node.names}
    else:
        return set()
    # pytest puts a test directory on sys.path, so `import sibling` works without a package.
    folder = ".".join(directory)
    return requests | {ImportRequest(f"{folder}.{module}", name) for module, name in requests}


def _re_exports(
    tree: ast.Module, directory: tuple[str, ...]
) -> dict[str, frozenset[ImportRequest]]:
    """Names a file takes from another module and binds exactly once, at its top level."""
    passed_on: dict[str, frozenset[ImportRequest]] = {}
    for node in tree.body:
        if isinstance(node, ast.ImportFrom):
            requests = _import_requests(node, directory)
            for alias in node.names:
                passed_on[alias.asname or alias.name] = frozenset(
                    request for request in requests if request.name == alias.name
                )
    times_bound = Counter(_bound_names(tree))
    return {name: found for name, found in passed_on.items() if times_bound[name] == 1}


def _bound_names(tree: ast.Module) -> Iterator[str]:
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom | ast.Import):
            yield from (alias.asname or alias.name for alias in node.names)
        elif isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
            yield node.name
        elif isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            yield node.id


def read_imports(root: Path, path: Path) -> FileImports:
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (SyntaxError, UnicodeDecodeError):
        return FileImports()
    directory = import_parts(path.relative_to(root).parent)
    requests: set[ImportRequest] = set()
    for node in ast.walk(tree):
        requests |= _import_requests(node, directory)
    return FileImports(frozenset(requests), _re_exports(tree, directory))


@dataclass(frozen=True)
class ImportGraph:
    """Who depends on each repo file.

    `users` need what the file defines, so they depend on everything it uses in turn.
    `loaders` only run it on the way to something else: a package's `__init__` that passes a
    name on. They depend on that file, and not on the other modules it imports.
    """

    root: Path
    imports: dict[Path, FileImports]
    users: dict[Path, set[Path]] = field(default_factory=dict)
    loaders: dict[Path, set[Path]] = field(default_factory=dict)

    @classmethod
    def of_repo(cls, root: Path) -> ImportGraph:
        modules = python_modules(root)
        graph = cls(
            root, {path: read_imports(root, path) for path in modules.values()}
        )  # each parsed once
        for path, file_imports in graph.imports.items():
            for request in file_imports.requests:
                graph._link(path, request, modules)
        return graph

    def _link(self, importer: Path, request: ImportRequest, modules: dict[str, Path]) -> None:
        seen: set[ImportRequest] = set()
        pending = [request]
        while pending:
            current = pending.pop()
            if current in seen:
                continue
            seen.add(current)
            module, name = current
            if name and f"{module}.{name}" in modules:
                pending.append(ImportRequest(f"{module}.{name}"))
                continue
            parts = module.split(".")
            for end in range(1, len(parts)):
                self._add(self.loaders, modules.get(".".join(parts[:end])), importer)
            target = modules.get(module)
            if target is None:
                continue
            passed_on = self.imports[target].re_exports.get(name) if name else None
            if passed_on and target.name == "__init__.py":
                self._add(self.loaders, target, importer)
                pending.extend(passed_on)
            else:
                self._add(self.users, target, importer)

    @staticmethod
    def _add(edges: dict[Path, set[Path]], imported: Path | None, importer: Path) -> None:
        if imported is not None and imported != importer:
            edges.setdefault(imported, set()).add(importer)

    def dependents(self, sources: list[Path]) -> set[Path]:
        """`sources` and every file that depends on one of them."""
        # A deleted or renamed-away file is in no module index: find its importers by name.
        # Such an importer no longer loads, so it counts as changed itself.
        removed = {dotted_name(self.root, path) for path in sources if _is_deleted_module(path)}
        broken = [path for path, found in self.imports.items() if removed & found.dotted_names()]
        changed = [*sources, *broken]
        reached: set[Path] = set()
        pending = [*changed, *(user for path in changed for user in self._loading(path))]
        while pending:
            current = pending.pop()
            if current not in reached:
                reached.add(current)
                pending.extend(self.users.get(current, ()))
        return reached

    def _loading(self, changed: Path) -> set[Path]:
        """Files that run `changed` while importing something, directly or through others."""
        found: set[Path] = set()
        pending = [changed]
        while pending:
            for loader in self.loaders.get(pending.pop(), set()) - found:
                found.add(loader)
                pending.append(loader)
        return found


def _is_deleted_module(path: Path) -> bool:
    return path.suffix == ".py" and not path.exists()
