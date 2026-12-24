"""SQLite table schema for exported items: names, column types, creation and migration.

Table and column names come from the site, the blueprint and its fields, so every one of them
is quoted (`quoted`) wherever it goes into SQL.
"""

import logging
import re
import sqlite3
from typing import Any

logger = logging.getLogger(__name__)

# What every table has beside the blueprint's fields.
RECORD_COLUMNS = ("id", "crawl_id", "url", "created_at")
# The LLM's relevance score of the page, 0 to 100; null when it was not asked. Tables made
# before it was stored gain it with the next crawl.
SCORE_COLUMN = "llm_score"


def quoted(name: str) -> str:
    """``name`` as an SQL identifier, whatever characters it holds."""
    return '"' + name.replace('"', '""') + '"'


def table_name_for(base_url: str, blueprint_id: str) -> str:
    """The table of one site and blueprint: ``en_wikipedia_org_<blueprint>``."""
    host = re.sub(r"^https?://", "", base_url).rstrip("/")
    return re.sub(r"[^0-9A-Za-z_]", "_", f"{host}_{blueprint_id}")


def column_for(field_name: str) -> str:
    """The column of a blueprint field. A field called like one of the record's own columns
    gets another name, so it cannot replace the page's address or the crawl's id."""
    return (
        f"{field_name}_field"
        if field_name.lower() in (*RECORD_COLUMNS, SCORE_COLUMN)
        else field_name
    )


def map_export_type(export_type: str) -> str:
    return {
        "real": "REAL",
        "int": "INTEGER",
        "json": "TEXT",
        "text": "TEXT",
    }.get(export_type, "TEXT")


def ensure_table(
    cursor: sqlite3.Cursor, table_name: str, extraction_blueprint: dict[str, Any]
) -> None:
    """Create the table for a blueprint's fields if missing, then bring an older one up to date.

    ``extraction_blueprint`` is the parsed JSON blueprint, hence ``Any`` values.
    """
    fields = {
        column_for(name): map_export_type(spec.get("export_type", "text"))
        for name, spec in extraction_blueprint.get("fields", {}).items()
    }
    fields = {SCORE_COLUMN: "REAL", **fields}
    columns = [f"{quoted(name)} TEXT" for name in RECORD_COLUMNS]
    columns += [f"{quoted(name)} {sql_type}" for name, sql_type in fields.items()]
    columns.append("PRIMARY KEY (crawl_id, id)")
    cursor.execute(f"CREATE TABLE IF NOT EXISTS {quoted(table_name)} ({', '.join(columns)})")
    migrate_primary_key(cursor, table_name)
    _add_missing_columns(cursor, table_name, fields)


def _add_missing_columns(cursor: sqlite3.Cursor, table_name: str, fields: dict[str, str]) -> None:
    """A field the blueprint gained since the table was made gets its column; the records
    stored before have no value in it."""
    info = cursor.execute(f"PRAGMA table_info({quoted(table_name)})").fetchall()
    present = {row[1].lower() for row in info}
    for name, sql_type in fields.items():
        if name.lower() not in present:
            cursor.execute(f"ALTER TABLE {quoted(table_name)} ADD COLUMN {quoted(name)} {sql_type}")
            logger.info("Added the column %s to %s", name, table_name)


def migrate_primary_key(cursor: sqlite3.Cursor, table_name: str) -> None:
    """Tables created before runs were isolated key rows on `id` alone, so a
    second crawl overwrote the first's rows. Rebuild them on (crawl_id, id)."""
    table = quoted(table_name)
    info = cursor.execute(f"PRAGMA table_info({table})").fetchall()
    pk = {row[1] for row in info if row[5]}
    if pk == {"crawl_id", "id"}:
        return
    cols = ", ".join(quoted(row[1]) for row in info)
    defs = ", ".join(f"{quoted(row[1])} {row[2]}" for row in info)
    legacy = quoted(f"{table_name}__legacy")
    cursor.execute(f"ALTER TABLE {table} RENAME TO {legacy}")
    cursor.execute(f"CREATE TABLE {table} ({defs}, PRIMARY KEY (crawl_id, id))")
    cursor.execute(f"INSERT OR REPLACE INTO {table} ({cols}) SELECT {cols} FROM {legacy}")
    cursor.execute(f"DROP TABLE {legacy}")
    logger.info("Migrated %s to primary key (crawl_id, id)", table_name)
