"""Scoring links: the score stage, the LLM scoring service, its context and result mapping.

Other areas import from `crawlviz.scoring`, never from a module inside it (ARCH-2).
"""

from .display_scale import DISPLAY_MAX, SCORE_DISPLAY_FACTORS, ScoreKind, to_display
from .link_buckets import percentile_cut_offs, ranking_score
from .results_mapper import ResultMapper
from .score_stage import ScoreStage
from .scoring_context import ScoringContext
from .scoring_service import ScoringService
from .settings import (
    HIGH_SCORE_LLM_FRACTION,
    HIGH_SCORE_RANDOM_FRACTION,
    LOW_SCORE_SAMPLE_FRACTION,
    MAX_LLM_LINKS_PER_NODE,
    NLP_HIGH_PERCENTILE,
    NLP_HIGH_SCORE_THRESHOLD,
    NLP_LOW_PERCENTILE,
    NLP_LOW_SCORE_THRESHOLD,
    NLP_PERCENTILE_BUCKETING,
    PERCENTILE_MIN_LINKS,
)

__all__ = [
    "DISPLAY_MAX",
    "HIGH_SCORE_LLM_FRACTION",
    "HIGH_SCORE_RANDOM_FRACTION",
    "LOW_SCORE_SAMPLE_FRACTION",
    "MAX_LLM_LINKS_PER_NODE",
    "NLP_HIGH_PERCENTILE",
    "NLP_HIGH_SCORE_THRESHOLD",
    "NLP_LOW_PERCENTILE",
    "NLP_LOW_SCORE_THRESHOLD",
    "NLP_PERCENTILE_BUCKETING",
    "PERCENTILE_MIN_LINKS",
    "SCORE_DISPLAY_FACTORS",
    "ResultMapper",
    "ScoreKind",
    "ScoreStage",
    "ScoringContext",
    "ScoringService",
    "percentile_cut_offs",
    "ranking_score",
    "to_display",
]
