"""Vectors kept on disk are the engine's own, and are computed once."""

from pathlib import Path

import numpy as np
import pytest

from crawlviz.benchmark.stored_embeddings import KEYS_PER_QUERY, StoredEmbeddings
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine


class CountingEngine(HashingEmbeddingEngine):
    def __init__(self) -> None:
        super().__init__()
        self.embedded: list[str] = []

    def encode(self, texts: str | list[str]) -> np.ndarray:
        self.embedded += [texts] if isinstance(texts, str) else texts
        return super().encode(texts)


def test_a_text_is_embedded_once_even_by_a_later_process(tmp_path: Path) -> None:
    file, engine = tmp_path / "vectors.sqlite", CountingEngine()
    first = StoredEmbeddings(engine, "m", file).encode(["black hole", "", "star", "black hole"])
    again = StoredEmbeddings(engine, "m", file).encode(["star", "moon", "black hole"])

    assert engine.embedded == ["black hole", "", "star", "moon"]
    plain = HashingEmbeddingEngine()
    np.testing.assert_array_equal(first, plain.encode(["black hole", "", "star", "black hole"]))
    np.testing.assert_array_equal(again, plain.encode(["star", "moon", "black hole"]))


def test_it_answers_in_the_shapes_of_the_engine(tmp_path: Path) -> None:
    plain = HashingEmbeddingEngine()
    stored = StoredEmbeddings(plain, "m", tmp_path / "vectors.sqlite")
    many = [f"text {n}" for n in range(KEYS_PER_QUERY + 1)]

    assert stored.dim == plain.dim
    assert stored.encode("star").shape == plain.encode("star").shape
    assert stored.encode([]).shape == plain.encode([]).shape
    stored.encode(many)
    np.testing.assert_array_equal(stored.encode(many), plain.encode(many))


def test_a_file_of_another_model_is_refused(tmp_path: Path) -> None:
    file = tmp_path / "vectors.sqlite"
    StoredEmbeddings(HashingEmbeddingEngine(), "one", file)
    with pytest.raises(ValueError, match="'one', not of 'two'"):
        StoredEmbeddings(HashingEmbeddingEngine(), "two", file)
