"""Builds the offline Wikipedia graph from a dated dump.

    python -m crawlviz.benchmark.wiki_dump DUMP_DIR OUT_DIR

Each ``*.xml*.bz2`` file of DUMP_DIR becomes one SQLite part with its articles as HTML pages
(see ``wikitext``). The parts are then joined into one link graph over article ids:
redirects lead to the article they name, and links to missing articles are dropped.
A part that is complete is not built again.
"""

import argparse
import bz2
import hashlib
import json
import logging
import sqlite3
import zlib
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from lxml import etree

from crawlviz.benchmark.wikitext import normalize_title, parse_article, redirect_target

logger = logging.getLogger(__name__)

ARTICLE_NAMESPACE = "0"
TITLE_HASH_BYTES = 8
ROWS_PER_COMMIT = 5000
# Redirects may point to redirects; a longer chain is a loop or a mistake.
MAX_REDIRECT_CHAIN = 5
BUILD_PROCESSES = 4
NO_ARTICLE = -1

_SCHEMA = """
CREATE TABLE article (
    row INTEGER PRIMARY KEY, title TEXT NOT NULL, title_hash INTEGER NOT NULL,
    is_disambiguation INTEGER NOT NULL, categories TEXT NOT NULL,
    page BLOB NOT NULL, links BLOB NOT NULL
);
CREATE TABLE redirect (title_hash INTEGER NOT NULL, target_hash INTEGER NOT NULL);
"""


def title_hash(title: str) -> int:
    """A signed 64-bit number for a title, the same in every process and run."""
    digest = hashlib.blake2b(title.encode(), digest_size=TITLE_HASH_BYTES).digest()
    return int.from_bytes(digest, "big", signed=True)


def read_pages(dump_file: Path) -> Iterator[tuple[str, str]]:
    """(title, wikitext) of every page in the article namespace, redirects included."""
    with bz2.open(dump_file) as stream:
        for _, page in etree.iterparse(stream, tag="{*}page", huge_tree=True):
            if page.findtext("{*}ns") == ARTICLE_NAMESPACE:
                title = page.findtext("{*}title") or ""
                yield title, page.findtext("{*}revision/{*}text") or ""
            page.clear()
            while page.getprevious() is not None:
                del page.getparent()[0]


def build_part(dump_file: Path, part_file: Path) -> int:
    """Write the articles of one dump file; returns how many. Skips a finished part."""
    if part_file.exists():
        with sqlite3.connect(part_file) as done:
            return int(done.execute("SELECT count(*) FROM article").fetchone()[0])
    unfinished = part_file.with_suffix(".unfinished")
    unfinished.unlink(missing_ok=True)
    database = sqlite3.connect(unfinished)
    database.execute("PRAGMA journal_mode = OFF")
    database.execute("PRAGMA synchronous = OFF")
    database.executescript(_SCHEMA)
    articles = 0
    for raw_title, wikitext in read_pages(dump_file):
        title = normalize_title(raw_title)
        target = redirect_target(wikitext)
        if target is not None:
            database.execute(
                "INSERT INTO redirect VALUES (?, ?)", (title_hash(title), title_hash(target))
            )
            continue
        article = parse_article(title, wikitext)
        links = np.array([title_hash(link) for link in article.links], dtype=np.int64)
        database.execute(
            "INSERT INTO article VALUES (NULL, ?, ?, ?, ?, ?, ?)",
            (
                title,
                title_hash(title),
                article.is_disambiguation,
                json.dumps(article.categories, ensure_ascii=False),
                zlib.compress(article.html.encode()),
                links.tobytes(),
            ),
        )
        articles += 1
        if articles % ROWS_PER_COMMIT == 0:
            database.commit()
    database.commit()
    database.close()
    unfinished.rename(part_file)
    return articles


class TitleIndex:
    """Finds an article's id from a title hash, following redirects."""

    def __init__(self, article_hashes: np.ndarray, redirects: np.ndarray) -> None:
        self._order = np.argsort(article_hashes, kind="stable")
        self._hashes = article_hashes[self._order]
        redirects = redirects[np.argsort(redirects[:, 0], kind="stable")]
        self._redirect_from, self._redirect_to = redirects[:, 0], redirects[:, 1]

    @staticmethod
    def _find(wanted: np.ndarray, known: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Where each wanted hash is in the sorted ``known``, and whether it is there."""
        if not len(known):
            return np.zeros(len(wanted), dtype=np.int64), np.zeros(len(wanted), dtype=bool)
        place = np.minimum(np.searchsorted(known, wanted), len(known) - 1)
        return place, known[place] == wanted

    def ids(self, hashes: np.ndarray) -> np.ndarray:
        """The article id for each hash, ``NO_ARTICLE`` where there is none."""
        wanted = hashes.copy()
        for _ in range(MAX_REDIRECT_CHAIN):
            place, is_redirect = self._find(wanted, self._redirect_from)
            if not is_redirect.any():
                break
            wanted[is_redirect] = self._redirect_to[place[is_redirect]]
        place, found = self._find(wanted, self._hashes)
        return np.where(found, self._order[place] if len(self._order) else 0, NO_ARTICLE)


def _unique_in_order(ids: np.ndarray) -> np.ndarray:
    _, first = np.unique(ids, return_index=True)
    return ids[np.sort(first)]


def join_parts(part_files: list[Path], out_dir: Path) -> dict[str, int]:
    """Write the link graph: ``offsets[i]:offsets[i + 1]`` of ``targets`` are article i's links.

    Article ids count through the parts in order; ``part_starts.npy`` holds each part's first id.
    ``title_hashes.npy`` and ``redirects.npy`` let a reader find an article by its title;
    ``titles.bin`` and ``title_offsets.npy`` hold the titles, so naming the links of a page
    takes no disk seeks.
    """
    hashes, redirects, part_starts = [], [], [0]
    for part in part_files:
        with sqlite3.connect(part) as database:
            rows = database.execute("SELECT title_hash FROM article ORDER BY row").fetchall()
            hashes.append(np.array(rows, dtype=np.int64).reshape(-1))
            pairs = database.execute("SELECT title_hash, target_hash FROM redirect").fetchall()
            redirects.append(np.array(pairs, dtype=np.int64).reshape(-1, 2))
        part_starts.append(part_starts[-1] + len(rows))
    title_hashes, all_redirects = np.concatenate(hashes), np.concatenate(redirects)
    np.save(out_dir / "title_hashes.npy", title_hashes)
    np.save(out_dir / "redirects.npy", all_redirects)
    index = TitleIndex(title_hashes, all_redirects)

    offsets, title_offsets = [0], [0]
    dropped = 0
    with (
        open(out_dir / "targets.bin", "wb") as targets,
        open(out_dir / "titles.bin", "wb") as names,
    ):
        article = 0
        for part in part_files:
            with sqlite3.connect(part) as database:
                articles = database.execute("SELECT title, links FROM article ORDER BY row")
                for title, links in articles:
                    title_offsets.append(title_offsets[-1] + names.write(title.encode()))
                    ids = index.ids(np.frombuffer(links, dtype=np.int64))
                    present = ids[ids != NO_ARTICLE]
                    dropped += len(ids) - len(present)
                    kept = _unique_in_order(present[present != article]).astype(np.int32)
                    targets.write(kept.tobytes())
                    offsets.append(offsets[-1] + len(kept))
                    article += 1
    np.save(out_dir / "offsets.npy", np.array(offsets, dtype=np.int64))
    np.save(out_dir / "title_offsets.npy", np.array(title_offsets, dtype=np.int64))
    np.save(out_dir / "part_starts.npy", np.array(part_starts, dtype=np.int64))
    return {
        "articles": part_starts[-1],
        "redirects": len(all_redirects),
        "links": offsets[-1],
        "links_to_missing_articles": int(dropped),
    }


def build(dump_dir: Path, out_dir: Path, processes: int = BUILD_PROCESSES) -> dict[str, int]:
    """Build every part, then the graph; returns the counts written to ``graph.json``."""
    out_dir.mkdir(parents=True, exist_ok=True)
    dump_files = sorted(dump_dir.glob("*.xml*.bz2"))
    if not dump_files:
        raise FileNotFoundError(f"No *.xml*.bz2 dump files in {dump_dir}.")
    parts = [out_dir / f"part{i:02}.sqlite" for i in range(len(dump_files))]
    with ProcessPoolExecutor(processes) as pool:
        counted = zip(dump_files, pool.map(build_part, dump_files, parts), strict=True)
        for dump_file, count in counted:
            logger.info("%s: %d articles", dump_file.name, count)
    counts = join_parts(parts, out_dir)
    record = {"schema_version": 1, "dump_files": [f.name for f in dump_files], **counts}
    (out_dir / "graph.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the offline Wikipedia graph from a dump.")
    parser.add_argument("dump_dir", type=Path)
    parser.add_argument("out_dir", type=Path)
    parser.add_argument("--processes", type=int, default=BUILD_PROCESSES)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    logger.info("%s", build(args.dump_dir, args.out_dir, args.processes))


if __name__ == "__main__":
    main()
