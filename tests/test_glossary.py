"""The glossary meanings file is generated from docs/glossary.md and stays in step with it."""

import pytest

from tools.gen_glossary import GLOSSARY_DOC, MEANINGS_FILE, GlossaryError, read_meanings, render


def _doc_meanings() -> dict[str, str]:
    return read_meanings(GLOSSARY_DOC.read_text(encoding="utf-8"))


def test_the_generated_meanings_match_the_glossary_doc() -> None:
    assert MEANINGS_FILE.read_text(encoding="utf-8") == render(_doc_meanings()), (
        "src/crawlviz/config/glossary_meanings.json is out of date: run "
        "uv run python -m tools.gen_glossary"
    )


def test_one_term_with_two_meanings_in_the_doc_is_refused() -> None:
    doc = (
        "| Say | Meaning |\n|---|---|\n| page | One thing. |\n\n"
        "| Say | Meaning |\n|---|---|\n| page | Another. |\n"
    )
    with pytest.raises(GlossaryError, match="'page'"):
        read_meanings(doc)


def test_markup_is_dropped_and_tables_without_a_meaning_column_are_skipped() -> None:
    doc = (
        "| Say | Key | Meaning |\n|---|---|---|\n"
        "| **final** priority | `priority` | The **order**. |\n\n"
        "| Say | Range |\n|---|---|\n| final priority | 0 to 1 |\n"
    )
    assert read_meanings(doc) == {"final priority": "The order."}
