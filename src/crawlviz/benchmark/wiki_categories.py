"""Which categories each article of the offline Wikipedia is in, and which are disambiguation pages.

    python -m crawlviz.benchmark.wiki_categories GRAPH_DIR

reads them once out of the parts that ``wiki_dump`` built; ``WikiCategories`` then answers from
memory. A topic of the study starts from the articles of a few categories.
"""

import argparse
import json
import logging
import re
import sqlite3
from pathlib import Path

import numpy as np

from crawlviz.benchmark.wiki_dump import read_through

logger = logging.getLogger(__name__)

NAMES_FILE = "category_names.json"
OFFSETS_FILE = "category_offsets.npy"
MEMBERSHIPS_FILE = "article_categories.npy"
DISAMBIGUATION_FILE = "disambiguation.npy"


def write_categories(folder: Path) -> int:
    """Write the category files beside the graph; returns how many categories there are."""
    numbers: dict[str, int] = {}
    memberships: list[int] = []
    offsets, disambiguation = [0], []
    for part in sorted(folder.glob("part*.sqlite")):
        read_through(part)
        with sqlite3.connect(part) as database:
            rows = "SELECT is_disambiguation, categories FROM article ORDER BY row"
            for is_disambiguation, categories in database.execute(rows):
                disambiguation.append(bool(is_disambiguation))
                memberships += [numbers.setdefault(c, len(numbers)) for c in json.loads(categories)]
                offsets.append(len(memberships))
        logger.info("%s: read, %d articles so far", part.name, len(disambiguation))
    (folder / NAMES_FILE).write_text(json.dumps(list(numbers), ensure_ascii=False), "utf-8")
    np.save(folder / OFFSETS_FILE, np.array(offsets, dtype=np.int64))
    np.save(folder / MEMBERSHIPS_FILE, np.array(memberships, dtype=np.int32))
    np.save(folder / DISAMBIGUATION_FILE, np.array(disambiguation, dtype=bool))
    return len(numbers)


class WikiCategories:
    """The categories of each article, by article id."""

    def __init__(self, folder: Path) -> None:
        self.names: list[str] = json.loads((folder / NAMES_FILE).read_text("utf-8"))
        self.is_disambiguation: np.ndarray = np.load(folder / DISAMBIGUATION_FILE)
        self._offsets: np.ndarray = np.load(folder / OFFSETS_FILE)
        self._memberships: np.ndarray = np.load(folder / MEMBERSHIPS_FILE)

    def matching(self, pattern: str) -> list[str]:
        """The category names that match a regular expression, case ignored."""
        found = re.compile(pattern, re.IGNORECASE)
        return [name for name in self.names if found.search(name)]

    def articles_in(self, names: list[str]) -> np.ndarray:
        """The articles in at least one of these categories, in id order."""
        wanted = np.isin(self.names, names)
        places = np.flatnonzero(wanted[self._memberships])
        return np.unique(np.searchsorted(self._offsets, places, side="right") - 1)


def main() -> None:
    parser = argparse.ArgumentParser(description="Read each article's categories.")
    parser.add_argument("graph_dir", type=Path)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    logger.info("%d categories", write_categories(args.graph_dir))


if __name__ == "__main__":
    main()
