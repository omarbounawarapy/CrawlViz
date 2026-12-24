"""Datasets name what was extracted, page through it and export it."""

import csv
import io
import json
import sqlite3
from pathlib import Path
from typing import Any

import pytest

from crawlviz.storage import DatasetNotFoundError, Datasets, write_export

TABLE = "en_wikipedia_org_my_bp"


@pytest.fixture
def db(tmp_path: Path) -> Path:
    path = tmp_path / "items.db"
    con = sqlite3.connect(path)
    con.execute(
        f"CREATE TABLE {TABLE} (id TEXT, crawl_id TEXT, url TEXT, created_at TEXT, "
        "llm_score REAL, title TEXT, headings TEXT)"
    )
    con.executemany(
        f"INSERT INTO {TABLE} VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
            ("a", "run-1", "https://en.wikipedia.org/a", "2026-01-01", 0, "=SUM(A1)", '["x", "é"]'),
            ("b", "run-1", "https://en.wikipedia.org/b", "2026-01-02", None, "[1] note", None),
            ("c", "run-2", "https://en.wikipedia.org/c", "2026-01-03", 87.5, 'say "hi",\nok', None),
        ],
    )
    con.execute("CREATE TABLE other (id TEXT, secret TEXT)")
    con.commit()
    con.close()
    return path


def _export(db: Path, export_format: Any, run_id: str | None = None) -> str:
    fields, records = Datasets(db).stream_records(TABLE, run_id=run_id)
    return "".join(write_export(fields, records, export_format, {"run-1": "offline"}.get))


def test_no_database_means_no_datasets(tmp_path: Path) -> None:
    missing = tmp_path / "items.db"
    assert Datasets(missing).list_datasets() == []
    with pytest.raises(DatasetNotFoundError):
        Datasets(missing).load_records(TABLE, run_id=None, limit=5, offset=0)
    assert not missing.exists()


def test_a_dataset_is_named_by_blueprint_and_site_with_its_runs(db: Path) -> None:
    (dataset,) = Datasets(db).list_datasets()
    assert (dataset.dataset_id, dataset.blueprint_name) == (TABLE, "my_bp")
    assert (dataset.site, dataset.records) == ("en.wikipedia.org", 3)
    assert [(run.run_id, run.records) for run in dataset.runs] == [("run-2", 1), ("run-1", 2)]


def test_records_come_newest_first_with_the_whole_count(db: Path) -> None:
    page = Datasets(db).load_records(TABLE, run_id=None, limit=2, offset=0)
    assert (page.total, [record["id"] for record in page.records]) == (3, ["c", "b"])
    of_one_run = Datasets(db).load_records(TABLE, run_id="run-1", limit=2, offset=1)
    assert (of_one_run.total, [record["id"] for record in of_one_run.records]) == (2, ["a"])


@pytest.mark.parametrize(
    "dataset_id", ["other", "sqlite_master", 'x"; DROP TABLE other; --', "", TABLE.upper()]
)
def test_only_a_table_of_records_is_a_dataset(db: Path, dataset_id: str) -> None:
    with pytest.raises(DatasetNotFoundError):
        Datasets(db).load_records(dataset_id, run_id=None, limit=5, offset=0)
    with pytest.raises(DatasetNotFoundError):
        Datasets(db).stream_records(dataset_id)


def test_csv_has_the_fields_then_where_each_record_comes_from(db: Path) -> None:
    header, first, second, third = csv.reader(io.StringIO(_export(db, "csv")))
    assert header == ["title", "headings", "url", "run_id", "run_mode", "score", "saved_at"]
    # Text from a web page never becomes a formula in a spreadsheet.
    assert first[0] == "'=SUM(A1)"
    # A score of 0 is a verdict; a page the LLM did not rate has none.
    assert (first[5], second[5], third[5]) == ("0.0", "", "87.5")
    assert (first[4], third[4]) == ("offline", "")
    assert third[0] == 'say "hi",\nok'


def test_jsonl_keeps_values_as_they_are_and_lists_as_lists(db: Path) -> None:
    first, second = (json.loads(line) for line in _export(db, "jsonl", "run-1").splitlines())
    assert (first["title"], first["headings"]) == ("=SUM(A1)", ["x", "é"])
    assert (second["title"], second["headings"], second["score"]) == ("[1] note", None, None)


def test_an_extracted_field_does_not_hide_where_the_record_comes_from() -> None:
    record = {"score": "9/10", "url": "u", "crawl_id": "r", "created_at": "t"}
    (line,) = write_export(["score"], [record], "jsonl", lambda _: None)
    exported = json.loads(line)
    assert (exported["score_field"], exported["score"]) == ("9/10", None)
