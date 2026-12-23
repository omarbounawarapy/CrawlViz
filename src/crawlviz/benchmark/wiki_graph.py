"""Reads the offline Wikipedia graph that ``wiki_dump`` builds: pages, links and distances."""

import json
import sqlite3
import zlib
from collections.abc import Iterable
from pathlib import Path

import numpy as np

from crawlviz.benchmark.wiki_dump import NO_ARTICLE, TitleIndex, title_hash
from crawlviz.benchmark.wikitext import normalize_title

UNREACHABLE = -1
# Links looked at in one go when measuring distances: 16 million ids are 64 MB.
LINKS_PER_BLOCK = 16_000_000


class WikiGraph:
    """Articles are numbered from 0; every method takes and returns these ids."""

    def __init__(self, folder: Path) -> None:
        self.offsets: np.ndarray = np.load(folder / "offsets.npy")
        self.targets: np.ndarray = (
            np.memmap(folder / "targets.bin", dtype=np.int32, mode="r")
            if self.offsets[-1]
            else np.zeros(0, dtype=np.int32)
        )
        self._part_starts: np.ndarray = np.load(folder / "part_starts.npy")
        self._index = TitleIndex(
            np.load(folder / "title_hashes.npy"), np.load(folder / "redirects.npy")
        )
        self._titles = (folder / "titles.bin").read_bytes()
        self._title_offsets: np.ndarray = np.load(folder / "title_offsets.npy")
        self._parts = [
            sqlite3.connect(f"file:{folder / f'part{i:02}.sqlite'}?mode=ro", uri=True)
            for i in range(len(self._part_starts) - 1)
        ]

    def __len__(self) -> int:
        return len(self.offsets) - 1

    def close(self) -> None:
        for part in self._parts:
            part.close()

    def find_all(self, titles: list[str]) -> list[int]:
        """The article with each title, redirects followed; ``NO_ARTICLE`` where there is none."""
        hashes = [title_hash(normalize_title(title)) for title in titles]
        found: list[int] = self._index.ids(np.array(hashes, dtype=np.int64)).tolist()
        return found

    def find(self, title: str) -> int:
        """The article with this title, redirects followed."""
        article = self.find_all([title])[0]
        if article == NO_ARTICLE:
            raise KeyError(f"No article is called {title!r}.")
        return article

    def _row(self, article: int, column: str) -> str | bytes | int:
        if not 0 <= article < len(self):
            raise IndexError(f"No article {article}: the graph has {len(self)}.")
        part = int(np.searchsorted(self._part_starts, article, side="right")) - 1
        row = article - int(self._part_starts[part]) + 1  # SQLite counts rows from 1
        query = f"SELECT {column} FROM article WHERE row = ?"
        value: str | bytes | int = self._parts[part].execute(query, (row,)).fetchone()[0]
        return value

    def title(self, article: int) -> str:
        if not 0 <= article < len(self):
            raise IndexError(f"No article {article}: the graph has {len(self)}.")
        start, end = self._title_offsets[article : article + 2]
        return self._titles[start:end].decode()

    def html(self, article: int) -> str:
        page = self._row(article, "page")
        assert isinstance(page, bytes)
        return zlib.decompress(page).decode()

    def categories(self, article: int) -> list[str]:
        names: list[str] = json.loads(str(self._row(article, "categories")))
        return names

    def is_disambiguation(self, article: int) -> bool:
        return bool(self._row(article, "is_disambiguation"))

    def links(self, article: int) -> np.ndarray:
        """The articles this one links to, in reading order."""
        return self.targets[self.offsets[article] : self.offsets[article + 1]]

    def links_without_hubs(self, most_in_links: int, goals: Iterable[int]) -> np.ndarray:
        """For each link, whether it stays open when hub articles are no longer linked to.

        Any article reaches nearly any other in about five links, because thousands of pages
        link to the same few (France, 2015, Anglais). Closing the links to articles with more than
        ``most_in_links`` leaves the links between related pages, and makes routes long. The
        goals stay linked to whatever their number of in-links.
        """
        in_links = np.bincount(self.targets, minlength=len(self))
        stays = in_links <= most_in_links
        stays[list(goals)] = True
        return np.asarray(stays[self.targets])

    def steps_to(self, goals: Iterable[int], is_open: np.ndarray | None = None) -> np.ndarray:
        """For each article, the fewest links to follow to reach a goal.

        ``is_open`` says for each link of ``targets`` whether it may be followed; None is all.
        """
        # A thinned graph has far fewer links and far longer routes, so its links are picked once.
        places = None if is_open is None else np.flatnonzero(is_open)
        targets = self.targets if places is None else np.asarray(self.targets)[places]
        steps, frontier = self._start(goals)
        step = 0
        while frontier.any():
            step += 1
            reached = np.zeros(len(self), dtype=bool)
            for start in range(0, len(targets), LINKS_PER_BLOCK):
                block = targets[start : start + LINKS_PER_BLOCK]
                found = np.flatnonzero(frontier[block]) + start
                links = found if places is None else places[found]
                reached[np.searchsorted(self.offsets, links, side="right") - 1] = True
            frontier = reached & (steps == UNREACHABLE)
            steps[frontier] = step
        return steps

    def steps_from(self, starts: Iterable[int]) -> np.ndarray:
        """For each article, the fewest links to follow from one of ``starts`` to it."""
        steps, frontier = self._start(starts)
        step = 0
        while frontier.any():
            step += 1
            reached = np.zeros(len(self), dtype=bool)
            for article in np.flatnonzero(frontier):
                reached[self.links(int(article))] = True
            frontier = reached & (steps == UNREACHABLE)
            steps[frontier] = step
        return steps

    def _start(self, articles: Iterable[int]) -> tuple[np.ndarray, np.ndarray]:
        steps = np.full(len(self), UNREACHABLE, dtype=np.int16)
        steps[list(articles)] = 0
        return steps, steps == 0
