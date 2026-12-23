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
from typing import BinaryIO, NamedTuple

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
ARTICLES_PER_BATCH = 20_000  # whose links are resolved at once
READ_AHEAD_BYTES = 8 * 1024 * 1024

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
            return int(done.execute("SELECT coalesce(max(row), 0) FROM article").fetchone()[0])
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


class _Copied(NamedTuple):
    """What one pass over the parts gives, apart from the titles and link hashes themselves."""

    title_hashes: np.ndarray
    redirects: np.ndarray
    title_offsets: np.ndarray
    link_offsets: np.ndarray
    part_starts: np.ndarray


class TitleIndex:
    """Finds an article's id from a title hash, following redirects."""

    def __init__(self, article_hashes: np.ndarray, redirects: np.ndarray) -> None:
        self.articles = len(article_hashes)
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


def _read_through(part: Path) -> None:
    """Bring a part into the disk cache in one sweep: reading its rows alone would seek."""
    with open(part, "rb", buffering=0) as file:
        while file.read(READ_AHEAD_BYTES):
            pass


def _copy_out(part_files: list[Path], names: BinaryIO, links: BinaryIO) -> _Copied:
    """Read each part once, copying its titles and link hashes to plain files."""
    hashes, redirects = [], []
    title_offsets, link_offsets, part_starts = [0], [0], [0]
    for part in part_files:
        _read_through(part)
        with sqlite3.connect(part) as database:
            rows = "SELECT title_hash, title, links FROM article ORDER BY row"
            for title_hash_value, title, link_hashes in database.execute(rows):
                hashes.append(title_hash_value)
                title_offsets.append(title_offsets[-1] + names.write(title.encode()))
                link_offsets.append(link_offsets[-1] + links.write(link_hashes) // TITLE_HASH_BYTES)
            pairs = database.execute("SELECT title_hash, target_hash FROM redirect").fetchall()
            redirects.append(np.array(pairs, dtype=np.int64).reshape(-1, 2))
        part_starts.append(len(hashes))
        logger.info("%s: read, %d articles so far", part.name, len(hashes))
    return _Copied(
        np.array(hashes, dtype=np.int64),
        np.concatenate(redirects),
        np.array(title_offsets, dtype=np.int64),
        np.array(link_offsets, dtype=np.int64),
        np.array(part_starts, dtype=np.int64),
    )


def _resolve(
    link_hashes: np.ndarray, sources: np.ndarray, index: TitleIndex
) -> tuple[np.ndarray, np.ndarray, int]:
    """The links as (source, target) article ids, and how many led to no article.

    A link to the article itself is left out, and so is a repeat; the rest keep their order.
    """
    targets = index.ids(link_hashes)
    present = targets != NO_ARTICLE
    kept = present & (targets != sources)
    sources, targets = sources[kept], targets[kept]
    pairs = sources * index.articles + targets
    first = np.sort(np.unique(pairs, return_index=True)[1])
    return sources[first], targets[first], int((~present).sum())


def join_parts(part_files: list[Path], out_dir: Path) -> dict[str, int]:
    """Write the link graph: ``offsets[i]:offsets[i + 1]`` of ``targets`` are article i's links.

    Article ids count through the parts in order; ``part_starts.npy`` holds each part's first id.
    ``title_hashes.npy`` and ``redirects.npy`` let a reader find an article by its title;
    ``titles.bin`` and ``title_offsets.npy`` hold the titles, so naming the links of a page
    takes no disk seeks.
    """
    unresolved = out_dir / "link_hashes.unfinished"
    with open(out_dir / "titles.bin", "wb") as names, open(unresolved, "wb") as links:
        copied = _copy_out(part_files, names, links)
    np.save(out_dir / "title_hashes.npy", copied.title_hashes)
    np.save(out_dir / "redirects.npy", copied.redirects)
    np.save(out_dir / "title_offsets.npy", copied.title_offsets)
    np.save(out_dir / "part_starts.npy", copied.part_starts)

    index = TitleIndex(copied.title_hashes, copied.redirects)
    articles = len(copied.title_hashes)
    link_counts = np.zeros(articles, dtype=np.int64)
    dropped = 0
    with open(unresolved, "rb") as links, open(out_dir / "targets.bin", "wb") as targets:
        for start in range(0, articles, ARTICLES_PER_BATCH):
            ends = copied.link_offsets[start : start + ARTICLES_PER_BATCH + 1]
            batch = np.arange(start, start + len(ends) - 1)
            sources = np.repeat(batch, np.diff(ends))
            hashes = np.frombuffer(links.read(len(sources) * TITLE_HASH_BYTES), dtype=np.int64)
            from_ids, to_ids, missing = _resolve(hashes, sources, index)
            targets.write(to_ids.astype(np.int32).tobytes())
            link_counts[batch] = np.bincount(from_ids - start, minlength=len(batch))
            dropped += missing
    unresolved.unlink()
    offsets = np.concatenate([[0], np.cumsum(link_counts)]).astype(np.int64)
    np.save(out_dir / "offsets.npy", offsets)
    return {
        "articles": articles,
        "redirects": len(copied.redirects),
        "links": int(offsets[-1]),
        "links_to_missing_articles": dropped,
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
