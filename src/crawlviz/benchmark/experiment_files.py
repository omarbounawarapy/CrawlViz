"""Reads the experiment's files: the frozen graphs in the data folder and the run records
in the results folder. Nothing here calls an LLM or writes a file."""

import json
import re
from pathlib import Path
from typing import Any

from crawlviz.benchmark.analyze import harvest_at
from crawlviz.benchmark.graph import FrozenGraph
from crawlviz.benchmark.results import RunRecord

# A data or result file is named by a plain file name: no folders, no spaces.
PLAIN_NAME = re.compile(r"[A-Za-z0-9_.-]+")
# How much of a graph file is read to tell a graph (it has pages) from a cache or a scrape.
GRAPH_SNIFF_BYTES = 65536
# A run that fetched less than this share of its budget ended early.
SHORT_RUN_FRACTION = 0.9
# The harvest depth shown in the run list.
SUMMARY_HARVEST_K = 30
# Judge labels: 0 not relevant, 1 relevant, 2 highly relevant.
RELEVANT_LABEL = 1
HIGHLY_RELEVANT_LABEL = 2


class ExperimentFileError(ValueError):
    """A requested experiment file name is not a plain name with the right suffix."""


def is_plain_name(name: str) -> bool:
    return PLAIN_NAME.fullmatch(name) is not None


def data_file(data_dir: Path, name: str, suffix: str) -> Path:
    """A file directly inside the data folder, by plain name."""
    if not is_plain_name(name) or not name.endswith(suffix):
        raise ExperimentFileError(f"bad file name: {name!r}")
    return data_dir / name


_graph_cache: dict[Path, tuple[float, FrozenGraph]] = {}


def load_graph(path: Path) -> FrozenGraph:
    """The frozen graph at ``path``, read again only when the file changed.

    Raises:
        FileNotFoundError: If there is no such file.
    """
    if not path.is_file():
        raise FileNotFoundError(path)
    mtime = path.stat().st_mtime
    hit = _graph_cache.get(path)
    if hit and hit[0] == mtime:
        return hit[1]
    graph = FrozenGraph.load(path)
    _graph_cache[path] = (mtime, graph)
    return graph


def graph_names(data_dir: Path) -> list[str]:
    """Graph files that carry pages (the raw scrape and caches are not graphs)."""
    out = []
    for path in sorted(data_dir.glob("*.json")):
        try:
            with path.open("rb") as f:
                head = f.read(GRAPH_SNIFF_BYTES)
        except OSError:
            continue
        if b'"pages"' in head:
            out.append(path.name)
    return out


def load_named_records(results_dir: Path) -> list[tuple[str, RunRecord]]:
    """Every readable run record, by file stem; unreadable files are skipped."""
    out = []
    for path in sorted(results_dir.glob("*.json")):
        try:
            out.append((path.stem, RunRecord.from_json(json.loads(path.read_text()))))
        except (OSError, ValueError, TypeError):
            continue
    return out


def load_record(results_dir: Path, name: str) -> RunRecord:
    """One run record by plain name.

    Raises:
        ExperimentFileError: If ``name`` is not a plain name.
        FileNotFoundError: If there is no such run.
    """
    if not is_plain_name(name):
        raise ExperimentFileError("bad run name")
    path = results_dir / f"{name}.json"
    if not path.is_file():
        raise FileNotFoundError(path)
    return RunRecord.from_json(json.loads(path.read_text()))


def is_short_run(record: RunRecord) -> bool:
    return bool(record.budget) and len(record.sequence) < SHORT_RUN_FRACTION * record.budget


def run_summary(name: str, record: RunRecord) -> dict[str, Any]:  # Any: JSON for the UI
    """The fields the run list shows for one record."""
    labels = record.labels
    return {
        "name": name,
        "graph": record.graph,
        "policy": record.policy,
        "rep": record.rep,
        "budget": record.budget,
        "valid": record.valid,
        "status": record.status,
        "replay": record.replay,
        "fetched": len(record.sequence),
        "found": sum(1 for v in labels if v >= RELEVANT_LABEL),
        "found_label2": sum(1 for v in labels if v == HIGHLY_RELEVANT_LABEL),
        "harvest30": harvest_at(labels, SUMMARY_HARVEST_K) if labels else None,
        "input_tokens": record.input_tokens,
        "output_tokens": record.output_tokens,
        "llm_calls": record.llm_calls,
        "llm_replayed": record.llm_replayed,
        "wall_seconds": record.wall_seconds,
        "replay_misses": record.replay_misses,
        "problems": record.problems,
        "short": is_short_run(record),
    }
