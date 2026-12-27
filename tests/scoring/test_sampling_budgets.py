"""How many links of a page are sent to the LLM, when the share is not a whole number."""

import random
from typing import Any, cast

import pytest

from crawlviz.scoring import ScoreStage
from crawlviz.shared import Link
from tests.stage_settings import FIXED_CUTS

PAGES = 4000


def stage(seed: int = 0) -> ScoreStage:
    return ScoreStage(
        cast(Any, None),
        cast(Any, None),
        cast(Any, None),
        low_threshold=0.2,
        high_threshold=0.75,
        high_score_llm_fraction=0.3,
        low_score_sample_fraction=0.1,
        high_score_random_fraction=0.25,
        rng=random.Random(seed),
        budget_rng=random.Random(seed + 1),
        **FIXED_CUTS,
    )


def links(count: int, nlp_score: float) -> list[Link]:
    found = [Link("https://example.test/a", "a", "") for _ in range(count)]
    for link in found:
        link._nlp_score = nlp_score
    return found


@pytest.mark.parametrize(("nlp_score", "share"), [(0.1, 0.1), (0.9, 0.3)])
@pytest.mark.parametrize("count", [1, 3, 7, 25])
def test_small_pages_are_sampled_at_the_configured_share(
    nlp_score: float, share: float, count: int
) -> None:
    scoring = stage()
    sent = sum(len(scoring.bucket_links(links(count, nlp_score))[0]) for _ in range(PAGES))
    assert sent / (PAGES * count) == pytest.approx(share, abs=0.03)


def test_a_page_with_few_links_drops_none_when_cut_offs_come_from_the_page() -> None:
    """Nothing on an off-topic page looks relevant, so a fixed cut-off would drop its every link
    and end the crawl there. Asking about a handful of links costs one small call."""
    scoring = stage()
    scoring.percentile_bucketing, scoring.percentile_min_links = True, 10
    page = links(9, 0.05)
    assert scoring.bucket_links(page) == (page, [], [])
    ten = [link for rank in range(10) for link in links(1, 0.01 * rank)]
    scoring.low_score_sample_fraction = 0.0
    assert scoring.bucket_links(ten)[2] == ten[:2]  # a page with enough links still drops


def test_every_link_ends_up_in_one_place() -> None:
    scoring = stage()
    for count in range(1, 30):
        page = links(count, 0.1) + links(count, 0.5) + links(count, 0.9)
        sampled, trusted, dropped = scoring.bucket_links(page)
        assert len(sampled) + len(trusted) + len(dropped) == len(page)
