"""Benchmark area of the UI: read the experiment's files, annotate the audit,
and run the benchmark CLIs as one background job.

Everything is file-based and lives under ``benchmark/``. Reads never call an
LLM. The only writes are the annotator TSVs (``audit_ui_<annotator>.tsv``,
never ``audit_filled.tsv``) and whatever the whitelisted CLIs themselves write.
"""

import csv
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from crawlviz.api.benchmark_jobs import router as jobs_router
from crawlviz.api.benchmark_paths import BENCH_DIR, DATA_DIR, RESULTS_DIR
from crawlviz.benchmark import (
    ExperimentFileError,
    FrozenGraph,
    RunRecord,
    audit_result,
    data_file,
    graph_names,
    graph_overview,
    graph_stats,
    harvest_curves,
    labels_of,
    load_graph,
    load_named_records,
    load_record,
    page_view,
    read_protocol,
    run_summary,
    seed_subgraph,
    token_estimate,
)

router = APIRouter(prefix="/benchmark", tags=["benchmark"])
router.include_router(jobs_router)

PROTOCOL_FILE = BENCH_DIR / "PROTOCOL.md"


def _graph(name: str) -> FrozenGraph:
    try:
        return load_graph(data_file(DATA_DIR, name, ".json"))
    except ExperimentFileError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=f"graph {name!r} not found") from exc


def _records() -> list[RunRecord]:
    return [record for _, record in load_named_records(RESULTS_DIR)]


@router.get("/runs")
def list_runs():
    return [run_summary(n, r) for n, r in load_named_records(RESULTS_DIR)]


@router.get("/runs/{name}")
def get_run(name: str):
    try:
        record = load_record(RESULTS_DIR, name)
    except ExperimentFileError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="run not found") from exc
    return {
        **run_summary(name, record),
        "sequence": record.sequence,
        "labels": record.labels,
        "manifest": record.manifest,
        "settings": record.settings,
    }


@router.get("/curves")
def get_curves(
    min_grade: int = Query(1, ge=1, le=2),
    max_k: int = Query(100, ge=1, le=500),
    budget: int | None = None,
):
    records = [r for r in _records() if budget is None or r.budget == budget]
    return harvest_curves(records, DATA_DIR, min_grade, max_k)


@router.get("/overview")
def overview():
    graphs = {}
    for name in graph_names(DATA_DIR):
        try:
            stats = graph_stats(_graph(name))
        except Exception:  # unreadable or half-written graph file
            continue
        graphs[name] = graph_overview(stats)
    key = DATA_DIR / "audit_key.json"
    return {
        "protocol": read_protocol(PROTOCOL_FILE),
        "graphs": graphs,
        "audit": audit_result(key, DATA_DIR / "audit_filled.tsv") if key.is_file() else None,
        "runs": len(_records()),
    }


@router.get("/graph")
def get_graph(
    name: str = "isi.json",
    max_depth: int = Query(1, ge=0, le=6),
    limit: int = Query(400, ge=10, le=3000),
):
    """Seed-centred subgraph of a frozen graph, relevant pages first."""
    return seed_subgraph(_graph(name), name, max_depth, limit)


@router.get("/page")
def get_page(name: str, graph: str = "isi.json"):
    page = page_view(_graph(graph), name)
    if page is None:
        raise HTTPException(status_code=404, detail="page not in graph")
    return page


@router.get("/estimate")
def estimate(budget: int = Query(50, ge=1)):
    """Tokens per fetched page of each recorded LLM arm, from the result files (none if never run)."""
    return token_estimate(_records(), budget)


# ── audit annotation ─────────────────────────────────────────────────────────

ANNOTATORS = ("1", "2")
SECOND_ANNOTATOR_ITEMS = 50  # annotator 2 labels the first 50 ids of the same TSV


def _audit_paths(annotator: str) -> Path:
    if annotator not in ANNOTATORS:
        raise HTTPException(status_code=422, detail="annotator must be 1 or 2")
    return DATA_DIR / f"audit_ui_{annotator}.tsv"


def _audit_rows(annotator: str = "1") -> list[dict]:
    path = DATA_DIR / "audit.tsv"
    if not path.is_file():
        raise HTTPException(
            status_code=404, detail="no audit sample; run `crawlviz.benchmark.audit sample`"
        )
    with path.open(newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    return rows[:SECOND_ANNOTATOR_ITEMS] if annotator == "2" else rows


@router.get("/audit")
def get_audit(annotator: str = "1"):
    """The sample for a human. The judge's label is never sent (blind audit)."""
    labels = labels_of(_audit_paths(annotator))
    items = [
        {
            "id": r["id"],
            "title": r["title"],
            "excerpt": r["excerpt"],
            "human_label": labels.get(r["id"]),
        }
        for r in _audit_rows(annotator)
    ]
    return {
        "annotator": annotator,
        "items": items,
        "done": sum(1 for i in items if i["human_label"] is not None),
    }


class LabelBody(BaseModel):
    human_label: int | None


@router.put("/audit/{item_id}")
def put_audit(item_id: str, body: LabelBody, annotator: str = "1"):
    if body.human_label not in (None, 0, 1, 2):
        raise HTTPException(status_code=422, detail="human_label must be 0, 1, 2 or null")
    path = _audit_paths(annotator)
    rows = _audit_rows(annotator)
    if item_id not in {r["id"] for r in rows}:
        raise HTTPException(status_code=404, detail="unknown item id")
    labels = labels_of(path)
    if body.human_label is None:
        labels.pop(item_id, None)
    else:
        labels[item_id] = body.human_label
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["id", "title", "excerpt", "human_label"])
        for r in rows:
            w.writerow([r["id"], r["title"], r["excerpt"], labels.get(r["id"], "")])
    tmp.replace(path)
    return {"id": item_id, "human_label": body.human_label, "done": len(labels)}


@router.post("/audit/score")
def score_audit(annotator: str = "1", source: str = "ui"):
    """Judge against a human. ``source=filled`` scores the original audit_filled.tsv."""
    key = DATA_DIR / "audit_key.json"
    if not key.is_file():
        raise HTTPException(status_code=404, detail="no audit key")
    tsv = DATA_DIR / "audit_filled.tsv" if source == "filled" else _audit_paths(annotator)
    second = annotator == "2" and source != "filled"
    result = audit_result(
        key,
        tsv,
        SECOND_ANNOTATOR_ITEMS if second else None,
        _audit_paths("1") if second else None,
    )
    if result is None:
        raise HTTPException(status_code=409, detail="no annotated items yet")
    return result
