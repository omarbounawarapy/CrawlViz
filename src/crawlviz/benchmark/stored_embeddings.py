"""An embedding engine that keeps every vector on disk, for studies that read pages many times.

The arms of a study meet the same links over and over, and embedding them takes most of a
run's time. Several processes may share one file.
"""

import hashlib
import sqlite3
from collections.abc import Iterable, Iterator
from itertools import batched
from pathlib import Path

import numpy as np

from crawlviz.nlp import BaseEmbeddingEngine

LOCK_TIMEOUT_SECONDS = 60.0
KEYS_PER_QUERY = 500  # below SQLite's limit on the parameters of one statement
KEY_BYTES = 16


def _key(text: str) -> bytes:
    return hashlib.blake2b(text.encode(), digest_size=KEY_BYTES).digest()


class StoredEmbeddings(BaseEmbeddingEngine):
    """``engine`` with its vectors kept in ``path``, which holds the vectors of ``model`` only.

    A text gets the vector of its first embedding ever after. Embedding it again in another
    batch may differ in the last digits, so this also makes runs repeatable.
    """

    def __init__(self, engine: BaseEmbeddingEngine, model: str, path: Path) -> None:
        self.engine = engine
        self._file = sqlite3.connect(path, timeout=LOCK_TIMEOUT_SECONDS)
        self._file.execute("PRAGMA journal_mode=WAL")
        # A crash of the machine may lose the last vectors; they are only embedded again.
        self._file.execute("PRAGMA synchronous=OFF")
        self._file.execute("CREATE TABLE IF NOT EXISTS model (name TEXT PRIMARY KEY)")
        self._file.execute(
            "CREATE TABLE IF NOT EXISTS vectors (text BLOB PRIMARY KEY, vector BLOB) WITHOUT ROWID"
        )
        with self._file:
            self._file.execute(
                "INSERT INTO model SELECT ? WHERE NOT EXISTS (SELECT 1 FROM model)", (model,)
            )
        (stored,) = self._file.execute("SELECT name FROM model").fetchone()
        if stored != model:
            raise ValueError(f"{path} holds vectors of {stored!r}, not of {model!r}.")

    def encode(self, texts: str | list[str]) -> np.ndarray:
        if isinstance(texts, str):
            vector: np.ndarray = self.encode([texts])[0]
            return vector
        keys = [_key(text) for text in texts]
        vectors = dict(self._load(set(keys)))
        missing = {key: text for key, text in zip(keys, texts, strict=True) if key not in vectors}
        if missing:
            encoded = self.engine.encode(list(missing.values())).astype(np.float32)
            vectors |= zip(missing, encoded, strict=True)
            self._save(zip(missing, encoded, strict=True))
        return np.stack([vectors[key] for key in keys]) if keys else self.engine.encode([])

    @property
    def dim(self) -> int:
        return self.engine.dim

    def _load(self, keys: Iterable[bytes]) -> Iterator[tuple[bytes, np.ndarray]]:
        for some in batched(keys, KEYS_PER_QUERY):
            marks = ",".join("?" * len(some))
            rows = self._file.execute(
                f"SELECT text, vector FROM vectors WHERE text IN ({marks})",
                some,
            )
            for key, vector in rows:
                yield key, np.frombuffer(vector, dtype=np.float32)

    def _save(self, vectors: Iterable[tuple[bytes, np.ndarray]]) -> None:
        with self._file:
            self._file.executemany(
                "INSERT OR IGNORE INTO vectors VALUES (?, ?)",
                ((key, vector.tobytes()) for key, vector in vectors),
            )
