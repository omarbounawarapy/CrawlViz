import asyncio
import hashlib
import logging
import re
from abc import ABC, abstractmethod
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING, Any

import numpy as np

if TYPE_CHECKING:  # importing it loads the whole ML stack, see _load
    from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)


# =========================================================
# ABSTRACT INTERFACE
# =========================================================


class BaseEmbeddingEngine(ABC):
    """Abstract interface for any embedding backend."""

    # What the UI names the engine by; None when there is nothing to name.
    model_name: str | None = None
    device: str | None = None

    async def encode_async(self, texts: str | list[str]) -> np.ndarray:
        """``encode`` for a running crawl. An engine that is slow enough to hold up the
        event loop overrides this; one that is not answers at once, without giving up its
        turn, so runs with stand-in embeddings keep an exact order of events."""
        return self.encode(texts)

    @abstractmethod
    def encode(self, texts: str | list[str]) -> np.ndarray:
        """Encode text(s) into embedding vector(s).

        Returns:
            An array of shape (dim,) for a single string, or (N, dim) for a list.
        """

    @property
    @abstractmethod
    def dim(self) -> int:
        """Embedding dimension."""


# =========================================================
# SENTENCE-TRANSFORMERS BACKEND (DEFAULT)
# =========================================================


class SentenceTransformerEngine(BaseEmbeddingEngine):
    """Wraps sentence-transformers. Lazy-loaded on first use.

    Default model: all-MiniLM-L6-v2 (384d, fast, strong).

    Loaded with local_files_only=True, so the model must already be
    cached (e.g. `python -c "from sentence_transformers import
    SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')"`)
    before the first crawl -- see the README setup steps.
    """

    device = "cpu"

    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        self.model_name = model_name
        self._model: SentenceTransformer | None = None
        self._dim: int | None = None
        # One thread: the model gets one call at a time, in the order they were made.
        self._worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="embedding")

    def _load(self) -> "SentenceTransformer":
        if self._model is None:
            # Deliberately local: sentence-transformers pulls in a full ML
            # stack, so we don't pay that import cost for backends/crawls
            # that never actually use this engine.
            from sentence_transformers import SentenceTransformer

            self._model = SentenceTransformer(
                self.model_name, local_files_only=True, device=self.device
            )
            self._dim = self._model.get_sentence_embedding_dimension()
            logger.info("Loaded embedding model '%s' (dim=%s)", self.model_name, self._dim)
        return self._model

    def encode(self, texts: str | list[str]) -> np.ndarray:
        model = self._load()
        batch = [texts] if isinstance(texts, str) else texts
        vectors: np.ndarray = model.encode(batch, show_progress_bar=False, convert_to_numpy=True)
        if isinstance(texts, str):
            first: np.ndarray = vectors[0]  # shape (dim,)
            return first
        return vectors

    async def encode_async(self, texts: str | list[str]) -> np.ndarray:
        """On a worker thread: a page with 600 links takes the model several seconds, and
        the live feed, the stop button and every timeout would wait for it."""
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(self._worker, self.encode, texts)

    @property
    def dim(self) -> int:
        """The model's own size, so the model is loaded to know it."""
        self._load()
        if self._dim is None:
            raise ValueError(f"The model {self.model_name!r} does not state its embedding size.")
        return self._dim


# =========================================================
# HASHING BACKEND (TESTS, OFFLINE RUNS)
# =========================================================


class HashingEmbeddingEngine(BaseEmbeddingEngine):
    """Deterministic bag-of-words embedding: each token is hashed into a
    bucket, counts are L2-normalised. Texts that share words are close,
    texts that share none are orthogonal. Needs no model, network or ML
    stack, so scoring, bucketing and space updates can be tested without
    sentence-transformers."""

    model_name = "hashing"

    def __init__(self, dim: int = 64):
        self._dim = dim

    def _one(self, text: str) -> np.ndarray:
        vec = np.zeros(self._dim, dtype=np.float32)
        for tok in re.findall(r"\w+", text.lower()):
            h = int.from_bytes(hashlib.blake2b(tok.encode(), digest_size=8).digest(), "big")
            vec[h % self._dim] += 1.0
        norm = np.linalg.norm(vec)
        return vec / norm if norm else vec

    def encode(self, texts: str | list[str]) -> np.ndarray:
        if isinstance(texts, str):
            return self._one(texts)
        return (
            np.stack([self._one(t) for t in texts])
            if texts
            else np.zeros((0, self._dim), np.float32)
        )

    @property
    def dim(self) -> int:
        return self._dim


# =========================================================
# FACTORY
# =========================================================


def create_embedding_engine(
    backend: str = "sentence_transformers",
    **kwargs: Any,  # Any: options differ per backend
) -> BaseEmbeddingEngine:
    """Factory function. Extend here to add new backends."""
    if backend == "sentence_transformers":
        model = kwargs.get("model_name", "all-MiniLM-L6-v2")
        return SentenceTransformerEngine(model_name=model)
    if backend == "hashing":
        return HashingEmbeddingEngine(dim=kwargs.get("dim", 64))
    raise ValueError(f"Unknown embedding backend: {backend!r}")
