import logging
import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.cluster import DBSCAN

logger = logging.getLogger(__name__)


def _json_default(o: object) -> object:
    if isinstance(o, np.generic):
        return o.item()
    if isinstance(o, np.ndarray):
        return o.tolist()
    return str(o)


@dataclass
class VectorEntry:
    key: str  # url or sentence hash
    vector: np.ndarray
    metadata: dict[str, Any] = field(default_factory=dict)


class VectorSpace:
    """Persistent semantic embedding space.

    Remains stable during a crawl session -- only batch-updated via flush.
    """

    def __init__(self, dim: int):
        self.dim = dim
        self.entries: list[VectorEntry] = []
        self.matrix: np.ndarray | None = None  # shape (N, dim) -- rebuilt on demand
        # The matrix with unit rows, for similarity_search; None until first used.
        self._unit_matrix: np.ndarray | None = None
        self._dirty = False
        self.version: int = 0

    # =========================================================
    # CORE MUTATIONS
    # =========================================================

    def add_vector(
        self, key: str, vector: np.ndarray, metadata: dict[str, Any] | None = None
    ) -> None:
        """Add a single vector. Marks matrix as dirty (rebuild on next access)."""
        entry = VectorEntry(key=key, vector=vector, metadata=metadata or {})
        self.entries.append(entry)
        self._dirty = True

    def add_batch(self, entries: list[tuple[str, np.ndarray, dict[str, Any]]]) -> None:
        """Batch-add vectors efficiently."""
        for key, vec, meta in entries:
            self.entries.append(VectorEntry(key=key, vector=vec, metadata=meta))
        self._dirty = True
        self.version += 1

    # =========================================================
    # MATRIX ACCESS
    # =========================================================

    def _rebuild_matrix(self) -> None:
        if self.entries:
            self.matrix = np.vstack([e.vector for e in self.entries])
        else:
            self.matrix = np.empty((0, self.dim))
        self._unit_matrix = None
        self._dirty = False

    def get_matrix(self) -> np.ndarray:
        if self._dirty or self.matrix is None:
            self._rebuild_matrix()
        assert self.matrix is not None  # _rebuild_matrix sets it
        return self.matrix

    def _get_unit_matrix(self) -> np.ndarray:
        matrix = self.get_matrix()
        if self._unit_matrix is None:
            norms = np.linalg.norm(matrix, axis=1, keepdims=True)
            self._unit_matrix = matrix / np.where(norms == 0, 1e-9, norms)
        return self._unit_matrix

    # =========================================================
    # SIMILARITY SEARCH
    # =========================================================

    def similarity_search(
        self,
        query: np.ndarray,
        top_k: int = 5,
        threshold: float = 0.0,
    ) -> list[tuple[str, float]]:
        """Find the entries most similar to `query`.

        Returns:
            (key, similarity) pairs sorted by descending similarity, where
            similarity = 1 - cosine_distance.
        """
        normalized = self._get_unit_matrix()
        if normalized.shape[0] == 0:
            return []

        safe_q = query / (np.linalg.norm(query) + 1e-9)
        similarities = normalized @ safe_q  # (N,)

        candidates = np.flatnonzero(similarities >= threshold)
        # Stable, so entries that tie keep the order they were added in.
        best = candidates[np.argsort(-similarities[candidates], kind="stable")][:top_k]
        return [(self.entries[i].key, float(similarities[i])) for i in best]

    # =========================================================
    # CLUSTERING
    # =========================================================

    def get_clusters(
        self,
        eps: float = 0.3,
        min_samples: int = 2,
    ) -> dict[int, list[str]]:
        """Run DBSCAN clustering on the current space.

        Returns:
            A mapping of cluster_id to the keys in that cluster.
            cluster_id == -1 means noise/outliers.
        """
        mat = self.get_matrix()
        if mat.shape[0] < 2:
            return {}

        db = DBSCAN(eps=eps, min_samples=min_samples, metric="cosine")
        labels = db.fit_predict(mat)

        clusters: dict[int, list[str]] = {}
        for idx, label in enumerate(labels):
            clusters.setdefault(int(label), []).append(self.entries[idx].key)

        return clusters

    # =========================================================
    # PERSISTENCE
    # =========================================================

    def save(self, path: str) -> None:
        """Write the space to ``<path>.npz`` (vectors) and ``<path>.json`` (keys,
        metadata, version, dim). Each file is replaced atomically."""
        base = Path(path)
        base.parent.mkdir(parents=True, exist_ok=True)
        matrix = (
            np.vstack([e.vector for e in self.entries])
            if self.entries
            else np.zeros((0, self.dim), dtype=np.float32)
        )
        meta = {
            "version": self.version,
            "dim": self.dim,
            "keys": [e.key for e in self.entries],
            "metadata": [e.metadata for e in self.entries],
        }
        npz_tmp = base.with_name(base.name + ".npz.tmp")
        json_tmp = base.with_name(base.name + ".json.tmp")
        with open(npz_tmp, "wb") as f:
            np.savez(f, vectors=matrix)
        with open(json_tmp, "w", encoding="utf-8") as f:
            json.dump(meta, f, default=_json_default)
        os.replace(npz_tmp, self._npz(base))
        os.replace(json_tmp, self._json(base))
        logger.info("Saved %d vectors (v%d) to %s", len(self.entries), self.version, path)

    def load(self, path: str) -> None:
        """Load a space written by `save`, replacing current state."""
        base = Path(path)
        with open(self._json(base), encoding="utf-8") as f:
            meta = json.load(f)
        with np.load(self._npz(base), allow_pickle=False) as data:
            matrix = data["vectors"]
        self.version = meta["version"]
        self.dim = meta["dim"]
        self.entries = [
            VectorEntry(key=k, vector=matrix[i], metadata=m)
            for i, (k, m) in enumerate(zip(meta["keys"], meta["metadata"]))
        ]
        self._dirty = True  # force matrix rebuild
        logger.info("Loaded %d vectors (v%d) from %s", len(self.entries), self.version, path)

    @staticmethod
    def exists(path: str) -> bool:
        base = Path(path)
        return VectorSpace._npz(base).exists() and VectorSpace._json(base).exists()

    @staticmethod
    def _npz(base: Path) -> Path:
        return base.with_name(base.name + ".npz")

    @staticmethod
    def _json(base: Path) -> Path:
        return base.with_name(base.name + ".json")

    # =========================================================
    # INTROSPECTION
    # =========================================================

    def __len__(self) -> int:
        return len(self.entries)

    def __repr__(self) -> str:
        return f"<VectorSpace entries={len(self.entries)} dim={self.dim} version={self.version}>"
