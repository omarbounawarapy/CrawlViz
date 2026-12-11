"""Benchmark area of the UI: read the experiment's files, annotate the audit,
and run the benchmark CLIs as one background job.

Everything is file-based and lives under ``benchmark/``. Reads never call an
LLM. The only writes are the annotator TSVs (``audit_ui_<annotator>.tsv``,
never ``audit_filled.tsv``) and whatever the whitelisted CLIs themselves write.
"""

from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from crawlviz.api.benchmark_jobs import router as jobs_router
from crawlviz.api.benchmark_paths import BENCH_DIR, DATA_DIR, RESULTS_DIR
from crawlviz.benchmark import (
    HUMAN_LABELS,
    ExperimentFileError,
    FrozenGraph,
    RunRecord,
    UnknownAnnotatorError,
    UnknownAuditItemError,
    annotation_items,
    audit_result,
    data_file,
    graph_names,
    graph_overview,
    graph_stats,
    harvest_curves,
    label_file,
    load_graph,
    load_named_records,
    load_record,
    page_view,
    read_protocol,
    run_summary,
    save_label,
    scoring_inputs,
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


def _label_file(annotator: str) -> Path:
    try:
        return label_file(DATA_DIR, annotator)
    except UnknownAnnotatorError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


NO_SAMPLE_DETAIL = "no audit sample; run `crawlviz.benchmark.audit sample`"


@router.get("/audit")
def get_audit(annotator: str = "1"):
    """The sample for a human. The judge's label is never sent (blind audit)."""
    _label_file(annotator)
    try:
        items = annotation_items(DATA_DIR, annotator)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=NO_SAMPLE_DETAIL) from exc
    return {
        "annotator": annotator,
        "items": items,
        "done": sum(1 for i in items if i["human_label"] is not None),
    }


class LabelBody(BaseModel):
    human_label: int | None


@router.put("/audit/{item_id}")
def put_audit(item_id: str, body: LabelBody, annotator: str = "1"):
    if body.human_label is not None and body.human_label not in HUMAN_LABELS:
        raise HTTPException(status_code=422, detail="human_label must be 0, 1, 2 or null")
    _label_file(annotator)
    try:
        done = save_label(DATA_DIR, annotator, item_id, body.human_label)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=NO_SAMPLE_DETAIL) from exc
    except UnknownAuditItemError as exc:
        raise HTTPException(status_code=404, detail="unknown item id") from exc
    return {"id": item_id, "human_label": body.human_label, "done": done}


@router.post("/audit/score")
def score_audit(annotator: str = "1", source: str = "ui"):
    """Judge against a human. ``source=filled`` scores the original audit_filled.tsv."""
    key = DATA_DIR / "audit_key.json"
    if not key.is_file():
        raise HTTPException(status_code=404, detail="no audit key")
    try:
        tsv, sampled, annotator1 = scoring_inputs(DATA_DIR, annotator, source)
    except UnknownAnnotatorError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    result = audit_result(key, tsv, sampled, annotator1)
    if result is None:
        raise HTTPException(status_code=409, detail="no annotated items yet")
    return result
