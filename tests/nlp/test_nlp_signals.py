"""FeatureExtractor signals and ScoreStage bucketing (pure logic, no models)."""

from typing import Any, cast

import numpy as np

from crawlviz.nlp.feature_extractor import FeatureExtractor
from crawlviz.scoring import ScoreStage
from crawlviz.shared import Link
from tests.stage_settings import FIXED_CUTS


def scored(score: float) -> Link:
    link = Link(url="/a", anchor="", context="")
    link._nlp_score = score
    return link


def pipeline(**kw: Any) -> ScoreStage:
    unused = cast(Any, None)  # bucketing asks neither scorer and tells nobody
    return ScoreStage(
        unused,
        unused,
        unused,
        low_threshold=0.2,
        high_threshold=0.75,
        high_score_llm_fraction=0.3,
        low_score_sample_fraction=0.0,
        high_score_random_fraction=0.0,
        **{**FIXED_CUTS, **kw},
    )


def test_vocab_coverage_counts_anchor_tokens_in_vocab() -> None:
    vocab = {"insulin", "diabetes"}
    assert FeatureExtractor.vocab_coverage("Insulin resistance", vocab) == 0.5
    assert FeatureExtractor.vocab_coverage("", vocab) == 0.0
    assert FeatureExtractor.vocab_coverage("anything", set()) == 0.0


def test_adaptive_radius_is_a_low_percentile_of_pairwise_distance() -> None:
    rng = np.random.default_rng(0)
    mat = rng.normal(size=(40, 16))
    r = FeatureExtractor.adaptive_radius(mat, 15)
    norm = mat / np.linalg.norm(mat, axis=1, keepdims=True)
    d = (1 - norm @ norm.T)[np.triu_indices(40, 1)]
    assert abs((d <= r).mean() - 0.15) < 0.02
    assert FeatureExtractor.adaptive_radius(mat[:2]) == 0.3  # too few vectors


def test_boilerplate_score_is_high_for_near_prototype_and_safe_without_any() -> None:
    protos = np.array([[1.0, 0.0], [0.0, 1.0]])
    assert FeatureExtractor.boilerplate_score(np.array([0.9, 0.1]), protos) > 0.9
    assert FeatureExtractor.boilerplate_score(np.array([1.0, 1.0]), None) == 0.0


def test_percentile_bucketing_separates_a_narrow_score_band() -> None:
    links = [scored(0.30 + i * 0.002) for i in range(100)]  # all "mid" under 0.20/0.75
    fixed, _, _ = pipeline().bucket_links(links)
    assert len(fixed) == 100  # fixed thresholds: everything goes to the LLM
    sampled, skipped, dropped = pipeline(
        percentile_bucketing=True, low_percentile=20, high_percentile=75
    ).bucket_links(links)
    assert len(dropped) >= 15 and len(skipped) >= 10 and len(sampled) < 100


def test_max_llm_links_keeps_best_ranked_and_rest_are_not_lost() -> None:
    links = [scored(i / 100) for i in range(20, 90)]
    sampled, skipped, dropped = pipeline(max_llm_links=10).bucket_links(links)
    assert len(sampled) == 10
    assert len(sampled) + len(skipped) + len(dropped) == len(links)
