"""How a page's links are ranked, split by NLP score and drawn at random.

`ScoreStage.bucket_links` puts these together to decide which links the LLM is asked about.
"""

import math
import random
from collections.abc import Sequence

import numpy as np

from crawlviz.shared import Link

# Links are ranked on scores rounded to this many decimals. Another numpy build moves the
# last digit of a score, and two links with one score must not trade places over it.
RANKING_DECIMALS = 6


def _rounded(score: float) -> float:
    return round(float(score), RANKING_DECIMALS)


def ranking_score(link: Link) -> float:
    """The link's NLP score as links are ranked and split by it."""
    return _rounded(link._nlp_score)


def rounded_budget(count: int, fraction: float, rng: random.Random) -> int:
    """``count * fraction`` as a whole number that is right on average.

    Rounding down would never sample from a page with fewer links than ``1 / fraction``;
    here the part left over is the chance of one more."""
    exact = count * fraction
    whole = math.floor(exact)
    return min(count, whole + (rng.random() < exact - whole))


def percentile_cut_offs(
    links: Sequence[Link], low_percentile: float, high_percentile: float
) -> tuple[float, float]:
    """The scores at two percentiles of this page's own links."""
    scores = [ranking_score(link) for link in links]
    return (
        _rounded(np.percentile(scores, low_percentile)),
        _rounded(np.percentile(scores, high_percentile)),
    )


def split_by_score(
    links: Sequence[Link], low_cut_off: float, high_cut_off: float
) -> tuple[list[Link], list[Link], list[Link]]:
    """The links below the low cut-off, those between the two (both included), and those
    above the high one, each in page order."""
    low: list[Link] = []
    mid: list[Link] = []
    high: list[Link] = []
    for link in links:
        score = ranking_score(link)
        if score < low_cut_off:
            low.append(link)
        elif score > high_cut_off:
            high.append(link)
        else:
            mid.append(link)
    return low, mid, high


def draw_at_random(
    links: Sequence[Link], count: int, rng: random.Random
) -> tuple[list[Link], list[Link]]:
    """`count` links drawn at random, and the rest, both in page order. Drawing none leaves
    `rng` as it was."""
    chosen = set(rng.sample(range(len(links)), count)) if count else set()
    drawn = [link for i, link in enumerate(links) if i in chosen]
    rest = [link for i, link in enumerate(links) if i not in chosen]
    return drawn, rest
