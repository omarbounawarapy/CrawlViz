"""
RuntimeConfig
=============
A validated, introspectable schema over the constants in config.py's
"SCORING CASCADE" / "NLP EMBEDDINGS" / "EXPORT" sections -- the tunable
surface a researcher needs visibility into to answer "what assumptions is
this crawl operating under?".

Why this exists
----------------
`config/blueprint_schema.py` already solved this exact problem for
blueprints: a Pydantic model as the single source of truth, with its
JSON schema exported for the frontend rather than hand-duplicated. That
model's own docstring documents three past incidents of drift between
independently-maintained copies of the same shape. `routes/blueprint_ui_schema.json`
took a further step -- a hand-written ui-hints JSON schema for
form-rendering -- but was never wired to anything on either side (dead
file). This module applies the
working half of that pattern (a Pydantic model, `Field(...)` for both
validation AND ui hints, `.model_json_schema()` generated rather than
hand-copied) to the runtime tuning surface described in the engineering
philosophy brief.

Scope
-----
`Crawler` takes a RuntimeConfig (defaulting to `default_runtime_config()`)
and reads these thresholds and batching sizes from it, so a run can carry
its own overrides. `GET /config` reports the defaults. The percentile
bucketing constants and the politeness settings stay in config.py.

Content rule
------------
Every field a user can see (not ``advanced``) carries an ``effect`` line:
one plain sentence on what changes when the value is raised or changed.
``tests/test_schema_content.py`` enforces it on the served schema.
"""

from __future__ import annotations

from typing import Any

from pydantic import ConfigDict, Field, field_validator, model_validator

from crawlviz.config.settings_guide import GLOSSARY, SECTION_GUIDE
from crawlviz.contracts import StoredFormatError, rename_pipeline_settings
from crawlviz.extract import UrlConfig
from crawlviz.fetch import FetchConfig, RetryConfig
from crawlviz.llm import (
    LlmConfig,
    PromptsConfig,
    ProvidersConfig,
)
from crawlviz.nlp import EmbeddingConfig, NlpConfig
from crawlviz.priority import DEFAULT_PRIORITY_STRATEGY, STRATEGY_REGISTRY, PriorityConfig
from crawlviz.scoring import (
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
from crawlviz.shared import ConfigSection, settings_field
from crawlviz.storage import ExportConfig
from crawlviz.telemetry import ObservabilityConfig


class ScoringCascadeConfig(ConfigSection):
    """The two-stage NLP -> LLM relevance cascade's tunable thresholds and
    sampling fractions (report section 0.13, "Evaluation multi-etapes")."""

    percentile_bucketing: bool = settings_field(
        NLP_PERCENTILE_BUCKETING,
        "Bucket links by per-node score percentile instead of the absolute thresholds.",
        "Scoring cascade",
        "segmented",
        options=[
            {"label": "Fixed score cut-offs", "value": False},
            {"label": "Per-page percentiles", "value": True},
        ],
        effect="Percentiles judge each link against its own page; fixed cut-offs judge every link against the same scale.",
    )

    low_threshold: float = settings_field(
        NLP_LOW_SCORE_THRESHOLD,
        "NLP similarity score below which a link is considered low-confidence.",
        "Scoring cascade",
        "range",
        unit="",
        step=0.01,
        pair="high_threshold",
        active_when=("percentile_bucketing", False),
        ge=0.0,
        le=1.0,
        effect="Raising it moves more links into the low-confidence bucket, where most are dropped.",
    )
    high_threshold: float = settings_field(
        NLP_HIGH_SCORE_THRESHOLD,
        "NLP similarity score above which a link is considered high-confidence.",
        "Scoring cascade",
        "range",
        unit="",
        step=0.01,
        pair="low_threshold",
        active_when=("percentile_bucketing", False),
        ge=0.0,
        le=1.0,
        effect="Lowering it moves more links into the high-confidence bucket, which the LLM judges less often.",
    )
    high_score_llm_fraction: float = settings_field(
        HIGH_SCORE_LLM_FRACTION,
        "Fraction of the high-confidence bucket still sent to the LLM rather than trusted outright.",
        "Scoring cascade",
        "slider",
        unit="",
        ge=0.0,
        le=1.0,
        effect="Lowering it saves LLM calls; raising it checks more of the high bucket with the LLM.",
    )
    high_score_random_fraction: float = settings_field(
        HIGH_SCORE_RANDOM_FRACTION,
        "Of the LLM-bound slice of the high bucket, the fraction chosen at random rather than by top NLP rank.",
        "Scoring cascade",
        "slider",
        unit="",
        ge=0.0,
        le=1.0,
        effect="Raising it checks more random high-bucket links, which corrects bias from always taking the top-ranked ones.",
    )
    low_score_sample_fraction: float = settings_field(
        LOW_SCORE_SAMPLE_FRACTION,
        "Fraction of the low-confidence bucket kept anyway, for exploration, instead of dropped outright.",
        "Scoring cascade",
        "slider",
        unit="",
        ge=0.0,
        le=1.0,
        effect="Raising it keeps more doubtful links for the LLM, so the crawl explores more and spends more calls.",
    )
    default_priority_strategy: str = settings_field(
        DEFAULT_PRIORITY_STRATEGY,
        "Priority strategy used when a blueprint doesn't specify one.",
        "Priority",
        "select",
        options=list(STRATEGY_REGISTRY),
        effect="Sets how the queue is ordered when a blueprint does not pick a strategy. Chosen with the cards above the weights.",
    )

    low_percentile: float = settings_field(
        NLP_LOW_PERCENTILE,
        "Percentile below which a link falls in the low bucket.",
        "Scoring cascade",
        "range",
        unit="%",
        step=1,
        pair="high_percentile",
        active_when=("percentile_bucketing", True),
        ge=0.0,
        le=100.0,
        effect="Raising it sends fewer links to the low bucket, so fewer are dropped outright.",
    )
    high_percentile: float = settings_field(
        NLP_HIGH_PERCENTILE,
        "Percentile above which a link falls in the high bucket.",
        "Scoring cascade",
        "range",
        unit="%",
        step=1,
        pair="low_percentile",
        active_when=("percentile_bucketing", True),
        ge=0.0,
        le=100.0,
        effect="Lowering it sends more links to the high bucket, which the LLM judges less often.",
    )
    percentile_min_links: int = settings_field(
        PERCENTILE_MIN_LINKS,
        "Fewer links than this on a page fall back to the absolute thresholds.",
        "Scoring cascade",
        unit="links",
        ge=1,
        effect="Raising it makes small pages use the fixed cut-offs instead of percentiles.",
    )
    max_llm_links_per_node: int = settings_field(
        MAX_LLM_LINKS_PER_NODE,
        "Hard cap on links sent to the LLM for one page.",
        "Scoring cascade",
        unit="links",
        ge=1,
        effect="Caps the LLM work of any single page; links above the cap are not judged by the LLM.",
    )
    llm_batch_size: int | None = settings_field(
        None,
        "Links per LLM call; empty sends all of a page's links in one call.",
        "Scoring cascade",
        advanced=True,
        unit="links",
        ge=1,
        effect="Smaller batches make more calls with shorter prompts; larger batches make fewer calls.",
    )

    @model_validator(mode="after")
    def _percentiles_ordered(self) -> "ScoringCascadeConfig":
        if self.low_percentile >= self.high_percentile:
            raise ValueError(
                "The low percentile must be below the high percentile "
                f"(now {self.low_percentile:g} and {self.high_percentile:g})."
            )
        return self

    @model_validator(mode="after")
    def _thresholds_ordered(self) -> "ScoringCascadeConfig":
        if self.low_threshold >= self.high_threshold:
            raise ValueError(
                "The low score cut-off must be below the high score cut-off "
                f"(now {self.low_threshold:g} and {self.high_threshold:g})."
            )
        return self


class PipelineSettings(ConfigSection):
    """Worker count and queue bound of one pipeline."""

    workers: int = settings_field(
        1,
        "Concurrent worker loops.",
        "Pipelines",
        "stepper",
        unit="",
        apply="live",
        ge=1,
        le=64,
        effect="More workers drain this stage's queue faster, so the crawl moves faster, but more work is held in memory at once and more calls go out in parallel.",
    )
    max_queue_size: int | None = settings_field(
        None,
        "Queue bound; empty is unbounded.",
        "Pipelines",
        "limit",
        unit="items",
        step=100,
        ge=1,
        effect="Caps how much work waits for this stage. Once it is full, the stage before it waits, so memory stays flat and the crawl slows. Empty lets memory grow without limit.",
    )

    @field_validator("max_queue_size", mode="before")
    @classmethod
    def _legacy_zero_is_unbounded(cls, v: Any) -> Any:
        """Settings saved before the bound became nullable stored 0 for 'no limit'."""
        return None if v == 0 else v


def _pl(workers: int) -> Any:
    return Field(default_factory=lambda: PipelineSettings(workers=workers))


class PipelinesConfig(ConfigSection):
    """Per-stage parallelism (crawlviz.crawl.stages: build_stages), one section per stage.
    Logging and canonicalization stay single-worker so output order is preserved."""

    extract: PipelineSettings = _pl(1)
    fetch: PipelineSettings = _pl(4)
    score: PipelineSettings = _pl(1)
    storage: PipelineSettings = _pl(1)
    filter: PipelineSettings = _pl(10)
    prioritize: PipelineSettings = _pl(10)
    transform: PipelineSettings = _pl(3)
    debug_log: PipelineSettings = _pl(2)
    retry: PipelineSettings = _pl(1)

    @model_validator(mode="before")
    @classmethod
    def _read_old_section_names(cls, data: Any) -> Any:
        """Move sections under their old names (``requests`` for ``fetch``) to the new ones,
        so presets, stored settings and patches from older clients keep working. A section
        given under both names is refused, naming both keys, because either value could be
        the one meant."""
        if not isinstance(data, dict):
            return data
        try:
            return rename_pipeline_settings({"pipelines": data})["pipelines"]
        except StoredFormatError as exc:
            raise ValueError(str(exc)) from exc


class RunConfig(ConfigSection):
    seed: int | None = settings_field(
        None,
        "Seed for every random stream; empty is unseeded.",
        "Run",
        unit="",
        effect="A fixed seed makes every random choice repeat, so two runs with the same settings sample the same links.",
    )
    stop_check_interval: float = settings_field(
        0.1,
        "Seconds between stop-condition checks on a quiet crawl.",
        "Run",
        unit="s",
        advanced=True,
        gt=0.0,
        effect="Shorter checks stop a quiet crawl sooner but use a little more CPU.",
    )
    shutdown_grace: float = settings_field(
        5.0,
        "Seconds the other tasks get to finish once a crawl stops.",
        "Run",
        unit="s",
        advanced=True,
        ge=0.0,
        effect="Longer gives in-flight work more time to finish before the crawl stops; shorter stops sooner.",
    )


class RuntimeConfig(ConfigSection):
    """Top-level runtime configuration: everything a researcher would want
    to see before trusting a crawl's results, beyond the per-run blueprint
    (target topic, seeds, extraction schema) already covered by
    config/blueprint_schema.py."""

    scoring_cascade: ScoringCascadeConfig = Field(default_factory=ScoringCascadeConfig)
    embeddings: EmbeddingConfig = Field(default_factory=EmbeddingConfig)
    export: ExportConfig = Field(default_factory=ExportConfig)
    fetch: FetchConfig = Field(default_factory=FetchConfig)
    pipelines: PipelinesConfig = Field(default_factory=PipelinesConfig)
    retries: RetryConfig = Field(default_factory=RetryConfig)
    priority: PriorityConfig = Field(default_factory=PriorityConfig)
    url: UrlConfig = Field(default_factory=UrlConfig)
    nlp: NlpConfig = Field(default_factory=NlpConfig)
    llm: LlmConfig = Field(default_factory=LlmConfig)
    observability: ObservabilityConfig = Field(default_factory=ObservabilityConfig)
    run: RunConfig = Field(default_factory=RunConfig)
    prompts: PromptsConfig = Field(default_factory=PromptsConfig)
    providers: ProvidersConfig = Field(default_factory=ProvidersConfig)

    model_config = ConfigDict(
        hide_input_in_errors=True,  # a refused provider URL must not be echoed back
        json_schema_extra={
            "ui_sections": [{"name": n, "help": h} for n, h in SECTION_GUIDE],
            "ui_glossary": GLOSSARY,
        },
    )


def default_runtime_config() -> RuntimeConfig:
    """The config currently in effect, read from config.py's constants."""
    return RuntimeConfig()
