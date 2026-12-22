"""The data page before the first crawl, when no items database exists yet."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import validation, validation_db


def test_no_items_database_means_no_tables(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    missing = tmp_path / "items.db"
    monkeypatch.setattr(validation_db, "ITEMS_DB_PATH", missing)
    app = FastAPI()
    app.include_router(validation.router)

    reply = TestClient(app).get("/validation/tables")

    assert reply.status_code == 200
    assert reply.json() == {"tables": []}
    assert not missing.exists()
