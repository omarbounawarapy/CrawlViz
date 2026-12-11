"""Every score kind is shown on one 0 to 100 scale."""

import pytest

from crawlviz.scoring import SCORE_DISPLAY_FACTORS, ScoreKind, to_display


@pytest.mark.parametrize(
    ("kind", "raw", "shown"),
    [("nlp", 0.42, 42.0), ("priority", 1.0, 100.0), ("llm", 73, 73.0)],
)
def test_each_kind_reaches_the_display_scale(kind: ScoreKind, raw: float, shown: float) -> None:
    assert to_display(kind, raw) == pytest.approx(shown)


def test_out_of_range_values_are_kept_within_the_scale() -> None:
    assert to_display("llm", 140) == 100.0
    assert to_display("nlp", -0.2) == 0.0


def test_every_kind_has_a_factor() -> None:
    assert set(SCORE_DISPLAY_FACTORS) == {"nlp", "llm", "priority"}
