"""Records are stored whatever the site, the blueprint and its fields are called."""

import asyncio
import sqlite3
from pathlib import Path
from typing import Any

import pytest

from crawlviz.crawl import EventBroker
from crawlviz.events import TransformationCompletedEvent
from crawlviz.shared import Domain, Node
from crawlviz.storage import ExportSink
from crawlviz.storage.export_tables import table_name_for


def _store(
    db: Path, base_url: str, blueprint_id: str, item: dict[str, Any], score: int | None = None
) -> list[Any]:
    """Export one item of a page of the site and return every stored row."""
    blueprint = {"extraction": {"fields": {name: {"export_type": "text"} for name in item}}}

    async def run() -> None:
        sink = ExportSink(
            "c1", blueprint_id, blueprint, EventBroker(), db_path=str(db), batch_size=50
        )
        node = Node(1, url="/a", domain=Domain("site", base_url, "a"))
        assert node.link is not None
        node.link.score = score
        await sink.put(TransformationCompletedEvent("1", node, [], [(item, "h1")], 1))
        await sink.stop()
        await sink.start()

    asyncio.run(run())
    con = sqlite3.connect(db)
    tables = con.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
    return [row for (name,) in tables for row in con.execute(f'SELECT * FROM "{name}"')]


@pytest.mark.parametrize(
    "base_url",
    ["https://my-site.com", "http://plain.org", "https://127.0.0.1:8080", "https://123.example"],
)
def test_the_records_of_any_site_are_stored(tmp_path: Path, base_url: str) -> None:
    rows = _store(tmp_path / "items.db", base_url, "bp", {"title": "kept"})
    assert [row[-1] for row in rows] == ["kept"]


@pytest.mark.parametrize("field", ["order", "published-date", "og:title", 'a "quoted" name'])
def test_a_field_may_have_any_name(tmp_path: Path, field: str) -> None:
    rows = _store(tmp_path / "items.db", "https://example.com", "my blueprint.v2", {field: "kept"})
    assert [row[-1] for row in rows] == ["kept"]


def test_a_field_called_like_a_record_column_does_not_replace_it(tmp_path: Path) -> None:
    (row,) = _store(tmp_path / "items.db", "https://example.com", "bp", {"url": "extracted"})
    assert row[2] == "https://example.com/a"
    assert row[-1] == "extracted"


def test_a_field_added_to_the_blueprint_later_is_stored(tmp_path: Path) -> None:
    db = tmp_path / "items.db"
    _store(db, "https://example.com", "bp", {"title": "first"})
    rows = _store(db, "https://example.com", "bp", {"title": "second", "year": "1998"})
    assert [row[-2:] for row in rows][-1] == ("second", "1998")


def test_an_ordinary_site_keeps_the_table_it_had() -> None:
    assert table_name_for("https://en.wikipedia.org", "bp") == "en_wikipedia_org_bp"


@pytest.mark.parametrize(("score", "stored"), [(None, None), (0, 0.0), (87, 87.0)])
def test_a_page_the_llm_did_not_rate_is_stored_without_a_score(
    tmp_path: Path, score: int | None, stored: float | None
) -> None:
    (row,) = _store(tmp_path / "items.db", "https://example.com", "bp", {"title": "t"}, score)
    assert row[4] == stored
