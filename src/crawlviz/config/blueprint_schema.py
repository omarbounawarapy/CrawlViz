"""
blueprint_schema.py
--------------------
Pydantic schema for the *assembled* blueprint dict -- the shape every
consumer (core.Crawler, crawlviz.storage.export_sink.ExportSink,
crawlviz.extract.item_extractor.ItemExtractor, nlp.SpaceUpdater's caller, ...)
actually reads.

This exists because the informal shape agreement between
BlueprintTranslator (the producer) and its consumers has silently
drifted out of sync three separate times in this codebase's history:

    1. ExportSink read `field_spec["store"]["type"]`, a key that
       never existed anywhere -- the translator only ever produced a
       flat `export_type`. Every field silently exported as TEXT.
    2. `stop_conditions.priority_strategy` was read by core.Crawler but
       never written by BlueprintTranslator at all -- every blueprint
       authored through the UI silently fell back to "balanced" no
       matter what was selected.
    3. The LLM *scoring* strategy (src/crawlviz/llm/prompts.py) and the frontier
       *priority* strategy (src/crawlviz/priority/strategy.py) share enough surface
       area (both called "strategy" informally, one name "exploration"
       used by both with different meanings) to be conflated in code
       and documentation.

BlueprintTranslator.translate() validates its assembled output against
`Blueprint` as a final pass, on top of (not instead of) its existing
hand-written checks -- so the *next* field anyone adds to a consumer
gets a validation error at blueprint-authoring time instead of a silent
runtime gap, provided this schema is kept in sync too. That's still a
manual step, but a single, declared, importable one instead of five
files' worth of implicit dict-shape agreement.
"""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator, ValidationError

from crawlviz.config.config import (
    DEFAULT_MAX_DEPTH,
    DEFAULT_MAX_DURATION_SECONDS,
    DEFAULT_MAX_NODES,
)
from crawlviz.config.extraction_profiles import ProfileError, resolve_profile_fields
from crawlviz.priority import DEFAULT_PRIORITY_STRATEGY, STRATEGY_REGISTRY

# =========================================================
# STRICT ENUMERATIONS -- single source of truth
# =========================================================

# LLM scoring strategy (blueprint key: scoring.strategy) -- biases the
# wording of the prompt sent to the scoring LLM. NOT the same as
# priority_strategy below; see src/crawlviz/llm/prompts.py and src/crawlviz/priority/strategy.py.
ALLOWED_STRATEGIES: frozenset[str] = frozenset(
    {
        "TOPICAL",
        "PATHFINDING",
        "EXPLORATION",
        "GOAL_ORIENTED",
        "DENSITY_FOCUSED",
        "UNCERTAINTY_BIASED",
    }
)

# Priority strategy (blueprint key: stop_conditions.priority_strategy) --
# sourced directly from the registry so it can't drift out of sync the
# way ALLOWED_STRATEGIES above still has to be hand-maintained (the LLM
# side has no equivalent registry to source from).
ALLOWED_PRIORITY_STRATEGIES: frozenset[str] = frozenset(STRATEGY_REGISTRY)

ALLOWED_EXPORT_TYPES: frozenset[str] = frozenset({"text", "real", "int", "json"})

ALLOWED_FIELD_TYPES: frozenset[str] = frozenset({"scalar", "list"})

_NO_CONFIG_TRANSFORMS: frozenset[str] = frozenset({"strip", "lowercase", "deduplicate", "join"})
_PARAMETERISED_TRANSFORMS: dict[str, list[str]] = {
    "truncate": ["max_len"],
    "regex": ["pattern"],
    "regex_extract": ["pattern"],
}
ALLOWED_TRANSFORMS: frozenset[str] = frozenset(
    _NO_CONFIG_TRANSFORMS | set(_PARAMETERISED_TRANSFORMS)
)


# What the embedding engines tokenise as a word (nlp/embedding_engine.py).
_WORD_CHARACTER = re.compile(r"\w")


class BlueprintSchemaError(ValueError):
    """Raised when an assembled blueprint doesn't match the shape its
    consumers actually expect. BlueprintTranslator catches this and
    re-raises as BlueprintValidationError so callers see one consistent
    exception type regardless of which validation layer caught the
    problem.
    """


# =========================================================
# FIELD-LEVEL SHAPE
# =========================================================
# This is the exact shape crawlviz.extract.item_extractor.FieldExtractor and
# crawlviz.storage.export_sink.ExportSink both read -- issue #1
# above was this shape drifting between the translator and
# ExportSink specifically.


class TransformStep(BaseModel):
    model_config = ConfigDict(extra="allow")  # regex/truncate carry extra params

    type: str

    @field_validator("type")
    @classmethod
    def _validate_type(cls, v: str) -> str:
        if v not in ALLOWED_TRANSFORMS:
            raise ValueError(f"Unknown transform {v!r}. Allowed: {sorted(ALLOWED_TRANSFORMS)}")
        return v


class FieldSpec(BaseModel):
    selector: str | None = None
    type: Literal["scalar", "list"] = "list"
    transform: list[TransformStep] = Field(default_factory=list)
    export_type: Literal["text", "real", "int", "json"] = "text"


class ExtractionConfig(BaseModel):
    mode: Literal["document", "container"] = "document"
    container: str | None = None
    fields: dict[str, FieldSpec] = Field(default_factory=dict)
    # Profile mode: the editor stores these and no `fields`; `resolve_extraction_profile`
    # fills `fields` in when the blueprint is loaded for a crawl.
    profile_mode: bool = False
    profile_id: str | None = None
    profile_field_checklist: list[str] | None = None

    @model_validator(mode="after")
    def _validate_profile(self) -> ExtractionConfig:
        if self.profile_mode:
            try:
                resolve_profile_fields(self.profile_id, self.profile_field_checklist)
            except ProfileError as exc:
                raise ValueError(str(exc)) from exc
        return self


# =========================================================
# TOP-LEVEL SECTIONS
# =========================================================


class ScoringParams(BaseModel):
    model_config = ConfigDict(extra="allow")

    scoring_type: str
    model_information: str


class ScoringConfig(BaseModel):
    strategy: str
    params: ScoringParams

    @field_validator("strategy")
    @classmethod
    def _validate_strategy(cls, v: str) -> str:
        if v not in ALLOWED_STRATEGIES:
            raise ValueError(f"Unknown strategy {v!r}. Allowed: {sorted(ALLOWED_STRATEGIES)}")
        return v


class ExpansionConfig(BaseModel):
    model_config = ConfigDict(extra="allow")

    style: str
    num_descriptions: int
    llm_type: str
    llm_model: str


class Seed(BaseModel):
    model_config = ConfigDict(extra="allow")

    url: str
    domain: str


class DomainConfig(BaseModel):
    model_config = ConfigDict(extra="allow")

    base_url: str
    link_selector: str


class StopConditions(BaseModel):
    max_nodes: int = DEFAULT_MAX_NODES
    max_depth: int = DEFAULT_MAX_DEPTH
    max_duration: float = DEFAULT_MAX_DURATION_SECONDS  # seconds, as the stopping stage reads it
    no_progress_timeout: float
    stop_url: str = ""
    # This default, and the validator below, are exactly what issue #2
    # in the module docstring was missing until this session.
    priority_strategy: str = Field(default_factory=lambda: DEFAULT_PRIORITY_STRATEGY)

    @field_validator("priority_strategy")
    @classmethod
    def _validate_priority_strategy(cls, v: str) -> str:
        if v not in ALLOWED_PRIORITY_STRATEGIES:
            raise ValueError(
                f"Unknown priority_strategy {v!r}. Allowed: {sorted(ALLOWED_PRIORITY_STRATEGIES)}"
            )
        return v


# The stop conditions a blueprint must give; the rest have defaults (read from the model, so
# the translator and the UI schema cannot drift from it).
REQUIRED_STOP_CONDITIONS: tuple[str, ...] = tuple(
    name for name, field in StopConditions.model_fields.items() if field.is_required()
)


# Stop conditions the crawler resolves itself, so the schema default must not be
# filled in: the blueprint's priority strategy, else the configured default
# (`crawlviz.crawl.stages.priority_strategy_name`). Filling it in would hide a changed
# config default.
STOP_CONDITIONS_RESOLVED_BY_CONFIG: frozenset[str] = frozenset({"priority_strategy"})


# Any: the values merge into the blueprint's raw JSON `stop_conditions` dict (a JSON boundary).
def stop_condition_defaults() -> dict[str, Any]:
    """The default of every optional stop condition, read from `StopConditions`.

    The crawler reads the raw blueprint dict, not the validated model, so it fills
    in what validation let the blueprint omit with these (one source for the defaults)."""
    return {
        name: field.get_default(call_default_factory=True)
        for name, field in StopConditions.model_fields.items()
        if not field.is_required() and name not in STOP_CONDITIONS_RESOLVED_BY_CONFIG
    }


class Blueprint(BaseModel):
    """The full assembled blueprint -- what BootStrapper/Crawler consume.

    `extra="allow"` everywhere except the parts that have already caused
    a real bug (FieldSpec/export_type, StopConditions.priority_strategy,
    ScoringConfig.strategy) -- tightening the rest further is worth doing
    incrementally, as each section proves what its consumers actually
    require, rather than guessing all of it up front.
    """

    model_config = ConfigDict(extra="allow")

    blueprint_id: str
    id: str
    target_topic: str
    seeds: list[Seed]
    domains: dict[str, DomainConfig]
    scoring: ScoringConfig
    expansion: ExpansionConfig
    extraction: ExtractionConfig
    stop_conditions: StopConditions

    @field_validator("target_topic")
    @classmethod
    def _require_word_in_target_topic(cls, topic: str) -> str:
        # A topic with no word character embeds to an all-zero vector, and every link
        # scored against it gets priority 0.
        if not _WORD_CHARACTER.search(topic):
            raise ValueError(
                "the target topic has no letters or digits; enter the subject the crawl "
                "should follow, for example 'type 2 diabetes'"
            )
        return topic

    @model_validator(mode="after")
    def _require_listed_seed_domains(self) -> Blueprint:
        base_urls = sorted({domain.base_url for domain in self.domains.values()})
        for seed in self.seeds:
            if seed.domain not in base_urls:
                raise ValueError(
                    f"the seed page {seed.url!r} names the domain {seed.domain!r}, which is not "
                    f"the base_url of a listed domain; use one of {base_urls}"
                )
        return self


def validate_blueprint(data: object) -> Blueprint:
    """Validate a raw blueprint dict, raising BlueprintSchemaError with one
    readable line per problem (``path: message``)."""
    if not isinstance(data, dict):
        raise BlueprintSchemaError("blueprint must be a JSON object")
    try:
        return Blueprint.model_validate(data)
    except ValidationError as exc:
        problems = "; ".join(
            f"{'.'.join(str(p) for p in err['loc']) or '(root)'}: {err['msg']}"
            for err in exc.errors(include_input=False, include_url=False)
        )
        raise BlueprintSchemaError(f"Invalid blueprint: {problems}") from exc
