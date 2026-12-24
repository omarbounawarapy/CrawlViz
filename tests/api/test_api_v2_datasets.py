"""/api/v2/datasets serves the extracted records and exports them as files."""

import sqlite3
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import datasets
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths

RECORDS = 450


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(datasets, "default_runtime_paths", lambda: paths)
    con = sqlite3.connect(paths.items_db)
    con.execute("CREATE TABLE x_org_bp (id TEXT, crawl_id TEXT, url TEXT, created_at TEXT, t TEXT)")
    con.executemany(
        "INSERT INTO x_org_bp VALUES (?, 'r', 'https://x.org/', 'now', 'words')",
        [(str(number),) for number in range(RECORDS)],
    )
    con.commit()
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(datasets.router)
    return TestClient(app, raise_server_exceptions=False)


def test_a_dataset_is_listed_and_read_in_pages(client: TestClient) -> None:
    (dataset,) = client.get("/api/v2/datasets").json()["datasets"]
    assert (dataset["blueprint_name"], dataset["site"], dataset["records"]) == ("bp", "x.org", 450)
    page = client.get("/api/v2/datasets/x_org_bp/records", params={"limit": 2}).json()
    assert (page["total"], len(page["records"])) == (RECORDS, 2)


@pytest.mark.parametrize(
    ("export_format", "media_type", "lines"),
    [("csv", "text/csv", RECORDS + 1), ("jsonl", "application/x-ndjson", RECORDS)],
)
def test_an_export_holds_every_record(
    client: TestClient, export_format: str, media_type: str, lines: int
) -> None:
    reply = client.get("/api/v2/datasets/x_org_bp/export", params={"format": export_format})
    assert reply.headers["content-type"].startswith(media_type)
    assert len(reply.text.splitlines()) == lines


def test_an_unknown_dataset_or_format_is_refused(client: TestClient) -> None:
    missing = client.get("/api/v2/datasets/nope/export")
    assert (missing.status_code, missing.json()["error"]["code"]) == (404, "dataset_not_found")
    assert client.get("/api/v2/datasets/x_org_bp/export?format=xlsx").status_code == 422
