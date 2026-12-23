"""A dump becomes a closed link graph with redirects followed."""

import bz2
import json
import sqlite3
import zlib
from pathlib import Path
from xml.sax.saxutils import escape

import numpy as np

from crawlviz.benchmark.wiki_dump import build

PAGES = [
    (
        "Trou noir",
        0,
        "Un [[astre]], la [[RG]] et la [[RG|théorie]], [[Page absente]], [[trou noir]]",
    ),
    ("RG", 0, "#REDIRECTION [[Relativité]]"),
    ("Relativité", 0, "#REDIRECT [[Relativité générale]]"),
    ("Discussion:Astre", 1, "[[Astre]]"),
]
MORE_PAGES = [
    ("Astre", 0, "[[Catégorie:Astronomie]] Voir [[Trou noir]]."),
    ("Relativité générale", 0, "Sans lien."),
    ("Boucle", 0, "#REDIRECT [[Boucle]]"),
]


def _write_dump(path: Path, pages: list[tuple[str, int, str]]) -> None:
    body = "".join(
        f"<page><title>{title}</title><ns>{space}</ns><id>1</id>"
        f"<revision><id>1</id><text>{escape(text)}</text></revision></page>"
        for title, space, text in pages
    )
    xml = f'<mediawiki xmlns="http://www.mediawiki.org/xml/export-0.11/">{body}</mediawiki>'
    path.write_bytes(bz2.compress(xml.encode()))


def test_the_graph_is_closed_and_follows_redirects(tmp_path: Path) -> None:
    dump, out = tmp_path / "dump", tmp_path / "out"
    dump.mkdir()
    _write_dump(dump / "w-articles1.xml-p1p9.bz2", PAGES)
    _write_dump(dump / "w-articles2.xml-p10p19.bz2", MORE_PAGES)
    counts = build(dump, out, processes=1)
    assert counts == {"articles": 3, "redirects": 3, "links": 3, "links_to_missing_articles": 1}

    titles, pages = [], []
    for part in sorted(out.glob("part*.sqlite")):
        with sqlite3.connect(part) as database:
            for title, page in database.execute("SELECT title, page FROM article ORDER BY row"):
                titles.append(title)
                pages.append(zlib.decompress(page).decode())
    offsets = np.load(out / "offsets.npy")
    targets = np.fromfile(out / "targets.bin", dtype=np.int32)
    linked = {
        title: [titles[t] for t in targets[offsets[i] : offsets[i + 1]]]
        for i, title in enumerate(titles)
    }
    # Each target once, in page order, without the link of the page to itself.
    assert linked == {
        "Trou noir": ["Astre", "Relativité générale"],
        "Astre": ["Trou noir"],
        "Relativité générale": [],
    }
    assert "théorie" in pages[0]
    assert json.loads((out / "graph.json").read_text())["articles"] == 3


def test_a_finished_part_is_not_built_again(tmp_path: Path) -> None:
    dump, out = tmp_path / "dump", tmp_path / "out"
    dump.mkdir()
    _write_dump(dump / "w-articles1.xml-p1p9.bz2", PAGES)
    build(dump, out, processes=1)
    built = (out / "part00.sqlite").stat().st_mtime_ns
    build(dump, out, processes=1)
    assert (out / "part00.sqlite").stat().st_mtime_ns == built
