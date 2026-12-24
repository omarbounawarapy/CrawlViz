"""The start check knows whether a crawl begins from a saved semantic space."""

from pathlib import Path

import numpy as np

from crawlviz.nlp import SpaceStore, VectorSpace, has_saved_space


def test_a_space_counts_for_its_own_blueprint_and_model_only(tmp_path: Path) -> None:
    space = VectorSpace(dim=2)
    space.add_vector(key="a", vector=np.array([1.0, 0.0], dtype=np.float32), metadata={})
    path = Path(SpaceStore(str(tmp_path), "model-a").space_path("site"))
    path.parent.mkdir(parents=True)
    space.save(str(path))

    assert has_saved_space(tmp_path, "site", "model-a")
    assert not has_saved_space(tmp_path, "site", "model-b")
    assert not has_saved_space(tmp_path, "other", "model-a")


def test_looking_creates_nothing(tmp_path: Path) -> None:
    assert not has_saved_space(tmp_path / "none", "site", "model-a")
    assert not (tmp_path / "none").exists()
