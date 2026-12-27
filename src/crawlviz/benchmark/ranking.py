"""How well a method ranks links, against the true number of links left to a relevant page.

Each function takes one score per link (higher is better) and the true ``steps`` of the page it
leads to (0 is a relevant page, ``UNREACHABLE`` means no route). Links with equal scores count
as if picked at random among them, so a method gains nothing from the order links came in.
Where every link is equally good there is no choice to judge, and the result is None.
"""

from dataclasses import dataclass

import numpy as np

from crawlviz.benchmark.wiki_graph import UNREACHABLE


@dataclass(frozen=True)
class RankingQuality:
    """One ranking of one set of links.

    Attributes:
        best_first: Chance that the link ranked first is one of the best ones.
        focus: 1 when every closer link is ranked above every farther one, 0 for a random
            order, -1 for the reverse. (Pairs ranked right minus pairs ranked wrong, as a
            share of the pairs that differ in true steps: Somers' D.)
        wasted_steps: True steps of the link ranked first, minus those of the best link.
        links_before_best: Links ranked above the first of the best ones.
        links: How many links were ranked.
    """

    best_first: float
    focus: float
    wasted_steps: float
    links_before_best: float
    links: int


def _comparable_steps(steps: np.ndarray) -> np.ndarray:
    """Steps where a page with no route is one step worse than the farthest page with one."""
    steps = np.asarray(steps, dtype=np.int64)
    return np.where(steps == UNREACHABLE, steps.max(initial=0) + 1, steps)


def _focus(scores: np.ndarray, steps: np.ndarray) -> float:
    right_minus_wrong = pairs = 0
    for level in np.unique(steps)[:-1]:
        closer = scores[steps == level]
        farther = np.sort(scores[steps > level])
        below = np.searchsorted(farther, closer, side="left").sum()
        above = (len(farther) - np.searchsorted(farther, closer, side="right")).sum()
        right_minus_wrong += int(below - above)
        pairs += len(closer) * len(farther)
    return right_minus_wrong / pairs


def _expected_links_before_best(scores: np.ndarray, is_best: np.ndarray) -> float:
    top = scores[is_best].max()
    tied = scores == top
    best_tied = int((tied & is_best).sum())
    other_tied = int(tied.sum()) - best_tied
    # In a random order of a tie, each other link comes before all b best ones with chance 1/(b+1).
    return int((scores > top).sum()) + other_tied / (best_tied + 1)


def ranking_quality(scores: np.ndarray, steps: np.ndarray) -> RankingQuality | None:
    """Judge one ranking, or None when all links are equally good (or there is only one)."""
    scores = np.asarray(scores, dtype=np.float64)
    if scores.shape != np.shape(steps):
        raise ValueError(f"{scores.shape} scores for {np.shape(steps)} links")
    if np.isnan(scores).any():
        raise ValueError("a link has no score")
    steps = _comparable_steps(steps)
    if len(steps) == 0 or steps.min() == steps.max():
        return None
    is_best = steps == steps.min()
    first = scores == scores.max()
    return RankingQuality(
        best_first=float(is_best[first].mean()),
        focus=_focus(scores, steps),
        wasted_steps=float(steps[first].mean() - steps.min()),
        links_before_best=_expected_links_before_best(scores, is_best),
        links=len(steps),
    )


def chance_quality(steps: np.ndarray) -> RankingQuality | None:
    """What a blind pick among these links gets: ``ranking_quality`` with every score equal."""
    return ranking_quality(np.zeros(len(steps)), steps)


def percentile_ranks(scores: np.ndarray) -> np.ndarray:
    """Scores as ranks from 0 (lowest) to 1 (highest), ties sharing their middle rank.

    Puts scores of different methods on one scale, so that they can be averaged.
    """
    scores = np.asarray(scores, dtype=np.float64)
    if len(scores) <= 1:
        return np.full(len(scores), 0.5)
    ordered = np.sort(scores)
    low = np.searchsorted(ordered, scores, side="left")
    high = np.searchsorted(ordered, scores, side="right") - 1
    return (low + high) / 2 / (len(scores) - 1)
