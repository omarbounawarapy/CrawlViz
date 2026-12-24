"""The benchmark statistics: which runs count, the metrics and the tables written from them."""

import json
import math
import sys
from pathlib import Path
from typing import Any

import pytest

from crawlviz.benchmark import RunResult, analyze
from crawlviz.benchmark.__main__ import report
from crawlviz.benchmark.analyze import (
    by_policy,
    dedupe_records,
    harvest_at,
    harvest_table_tex,
    mean_ci,
    wilcoxon,
    wilcoxon_table_tex,
)
from crawlviz.benchmark.results import ResultSink, RunRecord, load_records
from crawlviz.benchmark.run_health import RunHealth


def _record(policy: str, rep: int, labels: list[int], **fields: Any) -> RunRecord:
    """A valid, completed run on g.json; `fields` replaces or adds record fields."""
    return RunRecord(
        policy=policy,
        rep=rep,
        budget=len(labels),
        sequence=[f"p{i}" for i in labels],
        labels=labels,
        **{"graph": "g.json", "valid": True, "status": "completed", **fields},
    )


def test_invalid_repeats_stay_out_of_the_statistics(capsys: pytest.CaptureFixture[str]) -> None:
    def run(found: int, problems: tuple[str, ...] | list[str] = ()) -> RunResult:
        return RunResult(
            "cascade",
            ["p"] * 10,
            [1] * found + [0] * (10 - found),
            RunHealth(problems=list(problems)),
        )

    report("cascade", [run(8), run(6), run(0, ["ended after 3 of 10 pages"])], 10)
    out = capsys.readouterr().out
    assert "7.0" in out and "[8 6]" in out and "2/3 valid" in out and "INVALID" in out


def test_analysis_excludes_invalid_runs_and_pairs_the_wilcoxon_test() -> None:
    records = [_record("cascade", r, [1] * (6 + r) + [0] * (4 - r)) for r in range(8)]
    records += [_record("bfs", r, [1] * 3 + [0] * 7) for r in range(8)]
    records += [_record("bfs", 9, [1] * 10, valid=False)]
    groups = by_policy(records)
    assert len(groups["bfs"]) == 8
    assert harvest_at([1, 0, 2, 0], 4) == 0.5
    mean, ci = mean_ci([0.5, 0.7, 0.9])
    assert mean == pytest.approx(0.7) and ci > 0
    (row,) = wilcoxon(groups, 10)
    assert row["n"] == 8 and row["p"] < 0.05 and row["subject_mean"] > row["other_mean"]


def test_identical_policies_give_p_of_one_instead_of_crashing() -> None:
    records = [_record(p, r, [1, 0, 1, 0]) for p in ("cascade", "bfs") for r in range(3)]
    (row,) = wilcoxon(by_policy(records), 4)
    assert row["p"] == 1.0


def test_latex_tables_name_every_policy() -> None:
    records = [_record(p, r, [1, 0] * 5) for p in ("cascade", "anchor_lexical") for r in range(3)]
    groups = by_policy(records)
    table = harvest_table_tex(groups, ks=(5, 10))
    assert r"anchor\_lexical" in table and r"\toprule" in table and "0.600" in table
    assert r"anchor\_lexical" in wilcoxon_table_tex(wilcoxon(groups, 10), 10)


def test_analysis_counts_each_title_once(tmp_path: Path) -> None:
    graph = {
        "seed": "A",
        "pages": {
            "A": {"title": "Alpha", "links": []},
            "A2": {"title": "Alpha", "links": []},
            "B": {"title": "Beta", "links": []},
        },
    }
    (tmp_path / "g.json").write_text(json.dumps(graph))
    run = _record("bfs", 0, [1, 1, 0])
    run.sequence = ["A", "A2", "B"]
    run.graph = "g.json"
    other = _record("bfs", 1, [1])
    other.graph = "synthetic0"  # no graph file: left as is
    first, second = dedupe_records([run, other], tmp_path)
    assert first.sequence == ["A", "B"] and first.labels == [1, 0]
    assert second.labels == [1]


def test_analyze_metrics_on_known_runs(tmp_path: Path) -> None:
    labels = [2, 0, 1, 0]
    assert analyze.harvest_at(labels, 4) == 0.5
    assert analyze.harvest_at(labels, 4, min_grade=2) == 0.25
    assert analyze.recall_at(labels, 3, relevant_in_graph=10) == 0.2
    assert math.isnan(analyze.recall_at(labels, 3, 0))
    grades = {0: 50, 1: 2, 2: 1}  # ideal order 2, 1, 1
    ideal = 2 / 1 + 1 / math.log2(3) + 1 / 2
    got = 2 / 1 + 1 / math.log2(4)  # the run's [2, 0, 1]
    assert abs(analyze.ndcg_at(labels, 3, grades) - got / ideal) < 1e-9
    assert analyze.ndcg_at([2, 1, 1], 3, grades) == 1.0

    run = _record(
        "cascade",
        0,
        [1, 1, 0, 2],
        llm_calls=3,
        llm_replayed=1,
        input_tokens=1500,
        output_tokens=500,
    )
    assert analyze.efficiency(run) == (3 / 4, 3 / 2.0)
    assert math.isnan(analyze.efficiency(_record("bfs", 0, [1]))[0])

    records = [
        run,
        _record("cascade", 1, [0, 0], valid=False, status="failed"),
        _record("bfs", 0, [1], status="completed_early"),
        _record("cascade", 2, [1], replay=True, replay_misses=2, valid=False, status="failed"),
    ]
    assert analyze.validity_counts(records) == {
        "cascade": {"valid": 1, "invalid": 1, "early": 0},
        "bfs": {"valid": 1, "invalid": 0, "early": 1},
    }
    assert analyze.replay_counts(records) == {
        "cascade": {"replays": 1, "with_misses": 1, "misses": 2}
    }
    for tex in (
        analyze.validity_table_tex(records),
        analyze.replay_table_tex(records),
        analyze.efficiency_table_tex(analyze.by_policy(records)),
    ):
        assert tex.count(r"\begin{tabular}") == 1 and r"\end{tabular}" in tex

    (tmp_path / "g.json").write_text(
        '{"seed": "a", "pages": {"a": {"label": 2}, "b": {"relevant": true}, "c": {"label": 0}}}'
    )
    assert analyze.graph_grades(tmp_path, "g.json") == {0: 1, 1: 1, 2: 1}
    assert analyze.graph_grades(tmp_path, "missing.json") is None


def test_failed_replay_does_not_overwrite_the_live_record(tmp_path: Path) -> None:
    sink = ResultSink(tmp_path)
    sink.add(_record("cascade", 0, [1, 2]))
    sink.add(
        _record("cascade", 0, [1, 2], replay=True, replay_misses=3, valid=False, status="failed")
    )
    sink.add(_record("cascade", 0, [1, 2], replay=True, llm_replayed=9))
    recs = load_records(tmp_path)
    assert sorted((r.replay, r.replay_misses, r.valid) for r in recs) == [
        (False, 0, True),
        (True, 0, True),
        (True, 3, False),
    ]
    live = [r for r in recs if not r.replay]
    assert len(live) == 1 and live[0].llm_replayed == 0  # the live record is intact

    assert list(analyze.by_policy(recs)["cascade"]) == live  # replays are not extra samples
    assert analyze.validity_counts(recs) == {"cascade": {"valid": 1, "invalid": 0, "early": 0}}


def test_analyze_main_writes_every_table(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "g.json").write_text(
        json.dumps(
            {
                "seed": "a",
                "pages": {
                    f"p{i}": {"label": 2 if i < 3 else 1 if i < 8 else 0, "links": []}
                    for i in range(30)
                },
            }
        )
    )
    sink = ResultSink(tmp_path / "res")
    for rep in range(6):
        sink.add(
            _record(
                "cascade",
                rep,
                [2, 1, 1, 0, 1] * 8,
                llm_calls=10,
                input_tokens=4000,
                output_tokens=1000,
            )
        )
        sink.add(_record("bfs", rep, [0, 1, 0, 0, 0] * 8 if rep % 2 else [0, 0, 0, 1, 0] * 8))
    sink.add(_record("cascade", 9, [0], valid=False, status="failed"))
    out = tmp_path / "out"
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "analyze",
            "--results",
            str(tmp_path / "res"),
            "--out",
            str(out),
            "--graphs-dir",
            str(tmp_path),
            "--no-dedupe",
            "--ndcg",
        ],
    )
    analyze.main()
    names = {p.name for p in out.iterdir()}
    assert {
        "curves.csv",
        "harvest_table.tex",
        "harvest_label2_table.tex",
        "recall_table.tex",
        "efficiency_table.tex",
        "validity_table.tex",
        "replay_table.tex",
        "ndcg_table.tex",
        "wilcoxon_table.tex",
    } <= names
    printed = capsys.readouterr().out
    assert "cascade vs bfs" in printed and "6/1/0" in printed
    assert (
        "--"
        not in (out / "recall_table.tex").read_text().split(r"\midrule")[1].split(r"\bottomrule")[0]
    )
