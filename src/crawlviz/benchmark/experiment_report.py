"""The figures the benchmark page shows, built from run records and frozen graphs."""

import math
from pathlib import Path
from typing import Any

from crawlviz.benchmark.analyze import (
    by_policy,
    dedupe_records,
    efficiency,
    harvest_at,
    mean_ci,
    validity_counts,
)
from crawlviz.benchmark.experiment_files import is_short_run
from crawlviz.benchmark.graph import FrozenGraph
from crawlviz.benchmark.json_values import nan_to_none
from crawlviz.benchmark.results import RunRecord

# Graph statistics the overview shows, by key of graph_stats.stats.
OVERVIEW_GRAPH_STATS = (
    "pages",
    "edges",
    "absent_links",
    "reachable",
    "out_degree",
    "labels",
    "relevant_unreachable",
)
# How much of a page the page view sends.
PAGE_TEXT_CHARS = 3000
PAGE_LINKS_SHOWN = 60


def _finite_mean(values: list[float]) -> float | None:
    finite = [v for v in values if not math.isnan(v) and not math.isinf(v)]
    return sum(finite) / len(finite) if finite else None


def harvest_curves(
    records: list[RunRecord], data_dir: Path, min_grade: int, max_k: int
) -> dict[str, Any]:
    """Mean harvest@k with its 95% interval per policy, and each policy's cost figures."""
    records = dedupe_records(records, data_dir)
    groups = by_policy(records)
    series = {}
    # No curve beyond the longest run: past it the value is a constant, not a measurement.
    longest = max((len(r.sequence) for runs in groups.values() for r in runs), default=1)
    max_k = min(max_k, longest)
    for policy, runs in groups.items():
        points = []
        for k in range(1, max_k + 1):
            mean, ci = mean_ci([harvest_at(r.labels, k, min_grade) for r in runs])
            points.append({"k": k, "mean": nan_to_none(mean), "ci95": nan_to_none(ci)})
        eff = [efficiency(r) for r in runs]
        series[policy] = {
            "runs": len(runs),
            "points": points,
            "short": sum(1 for r in runs if is_short_run(r)),
            "tokens": sum(r.input_tokens + r.output_tokens for r in runs) / len(runs),
            "rel_per_call": _finite_mean([e[0] for e in eff]),
            "rel_per_1k_tokens": _finite_mean([e[1] for e in eff]),
        }
    return {"min_grade": min_grade, "series": series, "validity": validity_counts(records)}


def graph_overview(stats: dict[str, Any]) -> dict[str, Any]:
    """The overview's figures for one graph, from ``graph_stats.stats``."""
    return {
        **{key: stats[key] for key in OVERVIEW_GRAPH_STATS},
        "depth": [{"depth": d, **row} for d, row in stats["relevant_per_depth"].items()],
    }


def page_view(graph: FrozenGraph, name: str) -> dict[str, Any] | None:
    """One page of a frozen graph as the page view shows it, or None if it is not there."""
    page = graph.pages.get(name)
    if page is None:
        return None
    return {
        "id": name,
        "title": page.get("title"),
        "label": graph.label(name),
        "text": (page.get("text") or "")[:PAGE_TEXT_CHARS],
        "links": page["links"][:PAGE_LINKS_SHOWN],
    }


def token_estimate(records: list[RunRecord], budget: int) -> dict[str, Any]:
    """Tokens per fetched page of each recorded LLM arm, and what ``budget`` pages would cost.

    Replayed, invalid and token-free runs are left out; an arm never run has no entry.
    """
    per_arm: dict[str, list[float]] = {}
    for record in records:
        tokens = record.input_tokens + record.output_tokens
        if record.replay or not record.valid or not record.sequence or not tokens:
            continue
        arm = "cascade" if record.policy.startswith("cascade") else record.policy
        per_arm.setdefault(arm, []).append(tokens / len(record.sequence))
    return {
        "budget": budget,
        "arms": {
            arm: {
                "tokens_per_page": sum(v) / len(v),
                "runs": len(v),
                "tokens_for_budget": sum(v) / len(v) * budget,
            }
            for arm, v in per_arm.items()
        },
    }
