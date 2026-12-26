"""Links with the same score are split the same way on every machine."""

import random
from typing import Any, cast

import numpy as np
import pytest

from crawlviz.scoring import ScoreStage
from crawlviz.shared import Link

TIED = 0.0967270
# Another numpy build moves a float32 score by one step in either direction.
ONE_STEP_LOWER = float(np.nextafter(np.float32(TIED), np.float32(0)))
ONE_STEP_HIGHER = float(np.nextafter(np.float32(TIED), np.float32(1)))
SCORES = [0.01, 0.02, TIED, TIED, 0.3, 0.4]


def split(tied_scores: tuple[float, float]) -> list[list[str]]:
    scoring = ScoreStage(
        cast(Any, None),
        cast(Any, None),
        cast(Any, None),
        low_threshold=0.2,
        high_threshold=0.75,
        high_score_llm_fraction=0.5,
        low_score_sample_fraction=0.0,
        high_score_random_fraction=0.0,
        percentile_bucketing=True,
        percentile_min_links=1,
        low_percentile=40,
        high_percentile=60,
        max_llm_links=2,
        llm_batch_size=None,
        max_concurrency=1,
        rng=random.Random(0),
        budget_rng=random.Random(1),
    )
    scores = [*SCORES[:2], *tied_scores, *SCORES[4:]]
    links = [Link(f"l{i}", "", "") for i in range(len(scores))]
    for link, score in zip(links, scores, strict=True):
        link._nlp_score = score
    return [[link.url for link in part] for part in scoring.bucket_links(links)]


@pytest.mark.parametrize(
    "tied_scores",
    [(ONE_STEP_LOWER, ONE_STEP_HIGHER), (ONE_STEP_HIGHER, ONE_STEP_LOWER), (TIED, ONE_STEP_LOWER)],
)
def test_a_last_digit_difference_does_not_move_a_tied_link(
    tied_scores: tuple[float, float],
) -> None:
    assert split(tied_scores) == split((TIED, TIED))
