"""Ranking measures, checked against cases worked out by hand and a brute-force count."""

import itertools

import numpy as np
import pytest

from crawlviz.benchmark.ranking import RankingQuality, percentile_ranks, ranking_quality
from crawlviz.benchmark.wiki_graph import UNREACHABLE


def _quality(scores: list[float], steps: list[int]) -> RankingQuality:
    quality = ranking_quality(np.array(scores), np.array(steps))
    assert quality is not None
    return quality


def test_a_perfect_and_a_reversed_ranking() -> None:
    assert _quality([9, 5, 1], [1, 2, 4]) == RankingQuality(1.0, 1.0, 0.0, 0.0, 3)
    assert _quality([1, 5, 9], [1, 2, 4]) == RankingQuality(0.0, -1.0, 3.0, 2.0, 3)


def test_equal_scores_are_worth_a_random_order() -> None:
    quality = _quality([5, 5, 5, 5], [1, 1, 3, 3])
    assert quality.best_first == 0.5
    assert quality.focus == 0.0
    assert quality.wasted_steps == 1.0
    orders = set(itertools.permutations([1, 1, 3, 3]))
    assert quality.links_before_best == pytest.approx(np.mean([o.index(1) for o in orders]))


def test_a_page_with_no_route_is_the_worst() -> None:
    quality = _quality([9, 5, 1], [UNREACHABLE, 6, 2])
    assert quality.focus == -1.0
    assert quality.wasted_steps == 5.0


@pytest.mark.parametrize("steps", [[], [2], [3, 3, 3], [UNREACHABLE, UNREACHABLE]])
def test_no_choice_is_not_judged(steps: list[int]) -> None:
    assert ranking_quality(np.zeros(len(steps)), np.array(steps, dtype=np.int64)) is None


def test_a_missing_score_is_refused() -> None:
    with pytest.raises(ValueError, match="no score"):
        ranking_quality(np.array([1.0, np.nan]), np.array([1, 2]))
    with pytest.raises(ValueError, match="scores for"):
        ranking_quality(np.array([1.0]), np.array([1, 2]))


def test_focus_agrees_with_counting_every_pair() -> None:
    rng = np.random.default_rng(3)
    scores, steps = rng.integers(0, 8, 60), rng.integers(1, 6, 60)
    signs = [
        np.sign(scores[a] - scores[b]) * np.sign(steps[b] - steps[a])
        for a, b in itertools.combinations(range(60), 2)
        if steps[a] != steps[b]
    ]
    quality = ranking_quality(scores, steps)
    assert quality is not None
    assert quality.focus == pytest.approx(np.mean(signs))


def test_percentile_ranks() -> None:
    assert percentile_ranks(np.array([10, 30, 20, 20])).tolist() == [0, 1, 0.5, 0.5]
    assert percentile_ranks(np.array([7])).tolist() == [0.5]
