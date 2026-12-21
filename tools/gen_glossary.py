"""The glossary meanings the app shows, generated from docs/glossary.md.

docs/glossary.md is where a term's meaning is decided (NAME-4). This script reads every
table there with a "Say" and a "Meaning" column and writes the meanings, keyed by the
lower-case term, to src/crawlviz/config/glossary_meanings.json. The settings page's hover
definitions (crawlviz.config.settings_guide.GLOSSARY) take a term's text from that file,
so the doc and the app cannot drift; tests/tools/test_glossary.py fails when the committed file
no longer matches the doc.

    uv run python -m tools.gen_glossary
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GLOSSARY_DOC = ROOT / "docs/glossary.md"
MEANINGS_FILE = ROOT / "src/crawlviz/config/glossary_meanings.json"

SAY_COLUMN = "Say"
MEANING_COLUMN = "Meaning"
# Markdown that has no place in plain hover text: code ticks and bold or italic marks.
MARKUP = re.compile(r"[`*]")
TABLE_RULE = re.compile(r"^[\s|:-]+$")


class GlossaryError(ValueError):
    """The doc defines one term twice with different meanings."""


def _cells(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def _plain(text: str) -> str:
    return MARKUP.sub("", text).strip()


def read_meanings(doc_text: str) -> dict[str, str]:
    """``{term: meaning}`` from every Say/Meaning table in the glossary doc."""
    meanings: dict[str, str] = {}
    header: list[str] | None = None
    for line in doc_text.splitlines():
        if not line.startswith("|"):
            header = None
            continue
        cells = _cells(line)
        if header is None:
            header = cells if SAY_COLUMN in cells and MEANING_COLUMN in cells else []
            continue
        if not header or TABLE_RULE.match(line) or len(cells) != len(header):
            continue
        term = _plain(cells[header.index(SAY_COLUMN)]).lower()
        meaning = _plain(cells[header.index(MEANING_COLUMN)])
        if not term or not meaning:
            continue
        if meanings.get(term, meaning) != meaning:
            raise GlossaryError(
                f"docs/glossary.md defines {term!r} twice, with different meanings."
            )
        meanings[term] = meaning
    return meanings


def render(meanings: dict[str, str]) -> str:
    return json.dumps(meanings, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main() -> int:
    MEANINGS_FILE.write_text(
        render(read_meanings(GLOSSARY_DOC.read_text(encoding="utf-8"))), encoding="utf-8"
    )
    print(f"wrote {MEANINGS_FILE.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
