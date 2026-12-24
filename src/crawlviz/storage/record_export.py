"""Extracted records as a CSV or JSONL file.

Each record holds the extracted fields, then where it comes from: ``url``, ``run_id``,
``run_mode`` (offline or live, empty when the run did not record it), ``score`` (the LLM's
relevance score of the page from 0 to 100, empty when the LLM did not rate it) and
``saved_at``. An extracted field with one of these names is exported as ``<name>_field``.
"""

import csv
import io
import json
from collections.abc import Callable, Iterable, Iterator, Mapping
from typing import Any, Final, Literal

from crawlviz.storage.export_tables import SCORE_COLUMN

ExportFormat = Literal["csv", "jsonl"]
SOURCE_COLUMNS: Final = ("url", "run_id", "run_mode", "score", "saved_at")

# A spreadsheet runs a cell that starts with one of these as a formula. The text comes from
# web pages, so in a CSV file such a cell gets an apostrophe in front, which makes it text.
FORMULA_STARTS: Final = ("=", "+", "-", "@", "\t", "\r")

# Any: a stored value is text, a number or null; a list or object is stored as JSON text.
Record = Mapping[str, Any]


def write_export(
    fields: list[str],
    records: Iterable[Record],
    export_format: ExportFormat,
    run_mode_of: Callable[[str], str | None],
) -> Iterator[str]:
    """The lines of the file, one by one, the header of a CSV file first."""
    names = {field: f"{field}_field" if field in SOURCE_COLUMNS else field for field in fields}
    names.pop(SCORE_COLUMN, None)
    rows = (
        {name: record[field] for field, name in names.items()}
        | {
            "url": record["url"],
            "run_id": record["crawl_id"],
            "run_mode": run_mode_of(record["crawl_id"]),
            "score": record.get(SCORE_COLUMN),
            "saved_at": record["created_at"],
        }
        for record in records
    )
    if export_format == "csv":
        return _csv_lines([*names.values(), *SOURCE_COLUMNS], rows)
    return (json.dumps(_with_lists(row), ensure_ascii=False) + "\n" for row in rows)


def _csv_lines(header: list[str], rows: Iterable[dict[str, Any]]) -> Iterator[str]:
    line = io.StringIO()
    writer = csv.writer(line)
    yield _take(line, writer, [_safe_cell(name) for name in header])
    for row in rows:
        yield _take(line, writer, [_safe_cell(row[name]) for name in header])


def _take(line: io.StringIO, writer: Any, cells: list[Any]) -> str:
    writer.writerow(cells)
    text = line.getvalue()
    line.seek(0)
    line.truncate()
    return text


def _safe_cell(value: Any) -> Any:
    if isinstance(value, str) and value.startswith(FORMULA_STARTS):
        return f"'{value}"
    return value


def _with_lists(row: dict[str, Any]) -> dict[str, Any]:
    """The row with every list or object that was stored as JSON text turned back into one."""
    return {name: _parsed(value) for name, value in row.items()}


def _parsed(value: Any) -> Any:
    if not isinstance(value, str) or not value.startswith(("[", "{")):
        return value
    try:
        return json.loads(value)
    except ValueError:
        return value
