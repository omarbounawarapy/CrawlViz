"""The extracted records as datasets: one per site and blueprint, read-only.

A dataset is a table of the items database. Its id is the table's name. Every method reads
the file, so call them from a worker thread, not the event loop.
"""

import sqlite3
from collections.abc import Iterator
from contextlib import closing
from http import HTTPStatus
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict

from crawlviz.shared import CrawlvizError, ErrorCode
from crawlviz.storage.export_tables import RECORD_COLUMNS, quoted, table_name_for


class DatasetNotFoundError(CrawlvizError):
    code = ErrorCode.DATASET_NOT_FOUND
    http_status = HTTPStatus.NOT_FOUND

    def __init__(self, dataset_id: str) -> None:
        super().__init__(
            "There is no dataset with this id. Reload the page to see the current ones.",
            params={"dataset_id": dataset_id},
        )


class DatasetRun(BaseModel):
    """What one crawl added to a dataset."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    records: int
    # ISO 8601, in UTC.
    last_saved_at: str


class Dataset(BaseModel):
    """The records of one site and blueprint; `runs` come newest first."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: str
    blueprint_name: str
    site: str
    records: int
    runs: list[DatasetRun]


class RecordPage(BaseModel):
    """One page of records, newest first, and how many there are."""

    model_config = ConfigDict(extra="forbid")

    total: int
    # Any: the columns are the blueprint's fields; each value is text, a number or null.
    records: list[dict[str, Any]]


class Datasets:
    """The datasets in the items database at ``db_path``, which need not exist yet."""

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path

    def list_datasets(self) -> list[Dataset]:
        if not self._db_path.exists():
            return []
        with closing(self._connect()) as db:
            datasets = [_describe(db, table) for table in _record_tables(db)]
        return sorted(datasets, key=lambda dataset: (dataset.blueprint_name, dataset.site))

    def load_records(
        self, dataset_id: str, *, run_id: str | None, limit: int, offset: int
    ) -> RecordPage:
        """Raises DatasetNotFoundError if there is no such dataset."""
        with closing(self._open(dataset_id)) as db:
            where, params = _of_run(run_id)
            source = f"FROM {quoted(dataset_id)} {where}"
            (total,) = db.execute(f"SELECT COUNT(*) {source}", params).fetchone()
            rows = db.execute(
                f"SELECT * {source} ORDER BY created_at DESC, id LIMIT ? OFFSET ?",
                (*params, limit, offset),
            )
            return RecordPage(total=total, records=[dict(row) for row in rows])

    def stream_records(
        self, dataset_id: str, *, run_id: str | None = None
    ) -> tuple[list[str], Iterator[dict[str, Any]]]:
        """The names of the extracted fields, and every record in the order it was saved.

        Raises DatasetNotFoundError at once, not on the first record. The records are read one
        by one, so a large dataset is never held in memory.
        """
        with closing(self._open(dataset_id)) as db:
            fields = [name for name in _columns(db, dataset_id) if name not in RECORD_COLUMNS]
        return fields, self._read(dataset_id, run_id)

    def _read(self, dataset_id: str, run_id: str | None) -> Iterator[dict[str, Any]]:
        with closing(self._open(dataset_id)) as db:
            where, params = _of_run(run_id)
            query = f"SELECT * FROM {quoted(dataset_id)} {where} ORDER BY created_at, id"
            for row in db.execute(query, params):
                yield dict(row)

    def _open(self, dataset_id: str) -> sqlite3.Connection:
        """A connection to the database, once it is known to hold the dataset. The id comes
        from a URL, so it is compared with the tables there are before it goes into SQL."""
        if self._db_path.exists():
            db = self._connect()
            if dataset_id in _record_tables(db):
                return db
            db.close()
        raise DatasetNotFoundError(dataset_id)

    def _connect(self) -> sqlite3.Connection:
        # A reply is streamed from several worker threads, one after the other.
        db = sqlite3.connect(
            f"{self._db_path.resolve().as_uri()}?mode=ro", uri=True, check_same_thread=False
        )
        db.row_factory = sqlite3.Row
        return db


def _of_run(run_id: str | None) -> tuple[str, tuple[str, ...]]:
    return ("", ()) if run_id is None else ("WHERE crawl_id = ?", (run_id,))


def _columns(db: sqlite3.Connection, table: str) -> list[str]:
    return [row["name"] for row in db.execute(f"PRAGMA table_info({quoted(table)})")]


def _record_tables(db: sqlite3.Connection) -> list[str]:
    names = db.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
    return [name for (name,) in names if set(RECORD_COLUMNS) <= set(_columns(db, name))]


def _describe(db: sqlite3.Connection, table: str) -> Dataset:
    runs = [
        DatasetRun(run_id=row["crawl_id"] or "", records=row["records"], last_saved_at=row["last"])
        for row in db.execute(
            "SELECT crawl_id, COUNT(*) AS records, COALESCE(MAX(created_at), '') AS last "
            f"FROM {quoted(table)} GROUP BY crawl_id ORDER BY last DESC"
        )
    ]
    first = db.execute(f"SELECT url FROM {quoted(table)} LIMIT 1").fetchone()
    site = urlsplit(first["url"] or "").netloc if first else ""
    # The table is named after the site and the blueprint; what follows the site is the blueprint.
    prefix = table_name_for(site, "")
    named = site and table.startswith(prefix)
    return Dataset(
        dataset_id=table,
        blueprint_name=table.removeprefix(prefix) if named else table,
        site=site,
        records=sum(run.records for run in runs),
        runs=runs,
    )
