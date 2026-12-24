"""Each archived page says what it is called, in which language it is, and when it was read."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest

from crawlviz.events import PageFetchedEvent
from crawlviz.extract import CanonicalizeStage


async def _archived(tmp_path: Path, page: str) -> dict[str, object]:
    stage = CanonicalizeStage("run-1", None, str(tmp_path))
    await stage.writer.create_file()
    node = SimpleNamespace(get_id=lambda: 7, get_full_url=lambda: "https://example.org/a")
    await stage._on_page_fetched(PageFetchedEvent(correlation_id="7", node=node, content=page))
    await stage.writer.close_file()
    (line,) = (tmp_path / "run-1" / "documents.jsonl").read_text(encoding="utf-8").splitlines()
    document: dict[str, object] = json.loads(line)
    return document


@pytest.mark.parametrize(
    ("page", "title", "language"),
    [
        (
            '<html lang="ja"><head><title>\n 青空文庫 </title></head><body><p>x</p></body></html>',
            "青空文庫",
            "ja",
        ),
        ("<html><body><p>No head at all</p></body></html>", "", None),
        ('<?xml version="1.0"?><html xml:lang="de"><title>Ä</title></html>', "Ä", "de"),
        ("", "", None),
        ("<svg><title>An icon</title></svg>", "", None),
    ],
)
async def test_title_and_language_come_from_the_page(
    tmp_path: Path, page: str, title: str, language: str | None
) -> None:
    document = await _archived(tmp_path, page)

    assert (document["title"], document["language"]) == (title, language)
    assert document["text"] == page


async def test_the_time_is_utc_as_its_ending_says(tmp_path: Path) -> None:
    document = await _archived(tmp_path, "<p>x</p>")

    retrieved = datetime.fromisoformat(str(document["retrieved_at"]))
    assert abs(datetime.now(UTC) - retrieved) < timedelta(minutes=1)
