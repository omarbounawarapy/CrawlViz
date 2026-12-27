"""A text with no usable word embeds as zeros. It counts as missing and never makes a NaN."""

import logging
import math
import sys
from types import SimpleNamespace

import numpy as np
import pytest

from crawlviz.nlp import VectorSpace
from crawlviz.nlp.embedding_engine import SentenceTransformerEngine
from crawlviz.nlp.feature_extractor import FeatureExtractor

ZERO = np.zeros(3)
ACROSS, UP = np.array([1.0, 0.0, 0.0]), np.array([0.0, 1.0, 0.0])


def _features(
    link: np.ndarray, parent: np.ndarray, context: np.ndarray, rows: list[np.ndarray]
) -> dict[str, float]:
    space = VectorSpace(dim=3)
    space.add_batch([(f"v{i}", row, {}) for i, row in enumerate(rows)])
    return FeatureExtractor(target_top_k=2).extract_all(
        link_vec=link,
        anchor="lien",
        context_vec=context,
        parent_vec=parent,
        parent_content="page",
        space_matrix=space.get_matrix(),
        vector_space=space,
        cluster_centroids={0: rows[0]},
    )


@pytest.mark.parametrize("link", [ZERO, ACROSS])
@pytest.mark.parametrize("parent", [ZERO, UP])
@pytest.mark.parametrize("context", [ZERO, UP])
@pytest.mark.parametrize("rows", [[ZERO], [ZERO, UP], [UP, ACROSS]])
def test_every_feature_is_a_number(
    link: np.ndarray, parent: np.ndarray, context: np.ndarray, rows: list[np.ndarray]
) -> None:
    features = _features(link, parent, context, rows)
    assert all(math.isfinite(value) for value in features.values()), features


def test_a_zero_row_does_not_change_the_other_distances() -> None:
    with_zero = _features(ACROSS, UP, UP, [ACROSS, UP, ZERO])
    without = _features(ACROSS, UP, UP, [ACROSS, UP])
    assert with_zero["novelty_injection"] == without["novelty_injection"]
    assert with_zero["region_density"] == without["region_density"]


class _Model:
    def __init__(self, size: int | None) -> None:
        self.size = size

    def get_sentence_embedding_dimension(self) -> int | None:
        return self.size


def test_the_embedding_size_is_the_models(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)  # the size is also logged, and there may be none
    size: list[int | None] = [768]
    library = SimpleNamespace(SentenceTransformer=lambda *_, **__: _Model(size[0]))
    monkeypatch.setitem(sys.modules, "sentence_transformers", library)
    assert SentenceTransformerEngine("other-model").dim == 768
    size[0] = None
    with pytest.raises(ValueError, match="does not state"):
        _ = SentenceTransformerEngine("other-model").dim
