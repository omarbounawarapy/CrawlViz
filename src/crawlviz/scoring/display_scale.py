"""One display scale for every score: each kind is shown from 0 to 100.

Scores are kept raw where they are computed and sent: the NLP relevance and the link
priority run from 0 to 1, the LLM score from 0 to 100. People see them side by side, so
the API serves this table (``GET /api/v2/ui-config``), the UI multiplies by it, and exports
apply `to_display` in Python. Nothing else converts a score for display (ADR 12).
"""

from typing import Final, Literal

ScoreKind = Literal["nlp", "llm", "priority"]

DISPLAY_MAX: Final = 100

# What takes a raw score of each kind to the 0 to 100 display scale.
SCORE_DISPLAY_FACTORS: Final[dict[ScoreKind, float]] = {
    "nlp": 100.0,
    "llm": 1.0,
    "priority": 100.0,
}


def to_display(kind: ScoreKind, raw: float) -> float:
    """`raw` on the display scale, kept within 0 to 100."""
    return max(0.0, min(float(DISPLAY_MAX), raw * SCORE_DISPLAY_FACTORS[kind]))
