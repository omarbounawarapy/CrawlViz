"""A failed export flush keeps its rows so the next flush can write them."""

import sqlite3
from pathlib import Path

import pytest

from crawlviz.contracts import ExportFacts
from crawlviz.crawl import EventBroker
from crawlviz.shared import Domain, Node
from crawlviz.storage import ExportSink
from crawlviz.telemetry import StatusBoard

BLUEPRINT = {"extraction": {"fields": {"title": {"export_type": "text"}}}}


def _pipeline(db_path: str, board: StatusBoard | None = None) -> ExportSink:
    pipe = ExportSink(
        "c1", "bp", BLUEPRINT, EventBroker(), db_path=db_path, batch_size=50, status_reporter=board
    )
    pipe._init_db()
    return pipe


def _buffer_row(pipe: ExportSink, table: str, item_hash: str) -> None:
    node = Node(1, url="/a", domain=Domain("site", "https://example.com", "a"))
    pipe._buffer.append((table, node, {"title": "kept"}, BLUEPRINT["extraction"], item_hash))


def test_failed_batch_flush_keeps_the_rows_for_the_next_flush(tmp_path: Path) -> None:
    db = str(tmp_path / "items.db")
    pipe = _pipeline(db)
    _buffer_row(pipe, "t", "h1")

    pipe._flush_with_events("t")  # the table does not exist yet, so the insert fails
    assert len(pipe._buffer) == 1

    pipe._ensure_table("t", BLUEPRINT["extraction"])
    pipe._write_buffer()
    assert pipe.conn is not None
    pipe.conn.close()

    rows = sqlite3.connect(db).execute("SELECT crawl_id, title FROM t").fetchall()
    assert rows == [("c1", "kept")]


def test_failed_final_flush_raises_and_keeps_the_rows(tmp_path: Path) -> None:
    pipe = _pipeline(str(tmp_path / "items.db"))
    _buffer_row(pipe, "missing", "h1")

    with pytest.raises(sqlite3.OperationalError):
        pipe._flush()

    assert len(pipe._buffer) == 1
    assert pipe.conn is not None
    pipe.conn.close()


def test_the_board_counts_rows_written_and_rows_that_could_not_be(tmp_path: Path) -> None:
    board = StatusBoard()
    pipe = _pipeline(str(tmp_path / "items.db"), board)
    _buffer_row(pipe, "t", "h1")

    pipe._flush_with_events("t")  # no table yet
    shown = board.snapshot().subsystems["export"]
    assert (shown.state, shown.reason) == ("failed", "write_failed")
    assert shown.facts == ExportFacts(rows_failed=1)

    pipe._ensure_table("t", BLUEPRINT["extraction"])
    pipe._write_buffer()
    shown = board.snapshot().subsystems["export"]
    assert (shown.state, shown.facts) == ("ready", ExportFacts(rows_written=1))
    assert pipe.conn is not None
    pipe.conn.close()
