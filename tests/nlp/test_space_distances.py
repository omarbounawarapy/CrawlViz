"""The vectorised space arithmetic gives the numbers the row-by-row version gave, to the bit."""

import asyncio
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pytest
from scipy.spatial.distance import cosine

from crawlviz.nlp import LinkFeatureScorer, NlpConfig, VectorSpace
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.nlp.feature_extractor import FeatureExtractor, cosine_distances

ROWS = 90


def _space(matrix: np.ndarray) -> VectorSpace:
    space = VectorSpace(dim=matrix.shape[1])
    space.add_batch([(f"v{i}", row, {"text": f"word{i}"}) for i, row in enumerate(matrix)])
    return space


@pytest.mark.parametrize("dtype", [np.float32, np.float64])
@pytest.mark.parametrize("dim", [3, 64, 384])
@pytest.mark.parametrize("seed", range(5))
@pytest.mark.filterwarnings("ignore:invalid value:RuntimeWarning")
def test_cosine_distances_are_scipys_to_the_last_bit(
    dtype: type[np.floating], dim: int, seed: int
) -> None:
    rng = np.random.default_rng(seed)
    matrix = rng.normal(size=(ROWS, dim)).astype(dtype)
    matrix[7] = 0  # a text with no words embeds as zeros
    for vector in (rng.normal(size=dim).astype(dtype), matrix[3] * 2, matrix[7]):
        by_row = np.array([cosine(vector, row) for row in matrix])
        distances = cosine_distances(vector, matrix)
        assert distances.dtype == by_row.dtype
        assert np.array_equal(distances, by_row, equal_nan=True)


def test_density_and_novelty_alone_match_the_full_feature_vector() -> None:
    rng = np.random.default_rng(0)
    matrix = rng.normal(size=(ROWS, 16)).astype(np.float32)
    link, parent = matrix[0] + 0.1, matrix[1]
    extractor = FeatureExtractor(NlpConfig().target_top_k)
    features = extractor.extract_all(
        link, "anchor", link, parent, "content", matrix, _space(matrix), density_radius=0.8
    )
    assert features["region_density"] == extractor.region_density(link, matrix, radius=0.8) > 0
    assert features["novelty_injection"] == extractor.novelty_injection_score(link, matrix)


def test_search_returns_the_nearest_first_and_ties_in_the_order_added() -> None:
    space = _space(np.array([[0, 1], [1, 0], [2, 0], [1, 1], [-1, 0]], dtype=np.float32))
    query = np.array([1, 0], dtype=np.float32)
    assert [key for key, _ in space.similarity_search(query, top_k=5)] == ["v1", "v2", "v3", "v0"]

    space.add_vector("closest", np.array([3, 0], dtype=np.float32))
    assert "closest" in [key for key, _ in space.similarity_search(query, top_k=3)]


def test_clusters_are_found_again_only_when_the_space_changes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = HashingEmbeddingEngine()
    space = _space(np.stack([engine.encode(f"insulin glucose word{i % 2}") for i in range(12)]))
    scorer = LinkFeatureScorer(engine, NlpConfig())
    find_clusters = Mock(wraps=space.get_clusters)
    monkeypatch.setattr(space, "get_clusters", find_clusters)

    def centroids() -> dict[int, np.ndarray]:
        parent = SimpleNamespace(content="insulin")
        context = asyncio.run(
            scorer.parent_context(parent, space, engine.encode("insulin"), "insulin")
        )
        return context.cluster_centroids

    first = centroids()
    assert first and centroids() is first
    assert find_clusters.call_count == 1
    space.add_vector("new", engine.encode("insulin glucose"))
    assert not np.array_equal(centroids()[0], first[0])
    assert find_clusters.call_count == 2
