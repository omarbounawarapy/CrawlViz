"""The crawl's stages, in one ordered registry.

Each entry names a stage, the ``pipelines.<name>`` setting its workers and
queue come from, and how to build it. ``Crawler`` builds, subscribes and
starts the stages in this order, so a new stage is one entry here plus its
builder.
"""

import random
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, cast

from crawlviz.config import RuntimePaths
from crawlviz.config.blueprint_schema import stop_condition_defaults
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.crawl.event_broker import EventBroker
from crawlviz.crawl.stop_controller import StopConditions, StopController
from crawlviz.events import (
    Annotator,
    CrawlStage,
    Fetcher,
    RelevanceScorer,
    StatusReporter,
    WorkTracker,
)
from crawlviz.extract import CanonicalizeStage, ExtractStage, FilterStage, TransformStage
from crawlviz.fetch import FetchConfig, FetchStage, RetryStage
from crawlviz.llm import CallBudget
from crawlviz.priority import PrioritizeStage
from crawlviz.scoring import ScoreStage
from crawlviz.shared import NetworkClient
from crawlviz.storage import ExportSink, Storage, StorageSink
from crawlviz.telemetry import CrawlLogSink, DebugLogSink


@dataclass(frozen=True)
class StageInputs:
    """Everything a stage builder reads: the run's settings and the shared
    services the stages are given."""

    broker: EventBroker
    storage: Storage
    config: RuntimeConfig
    paths: RuntimePaths
    crawl_id: str
    # The blueprint as loaded from JSON (BootStrapper validates it first).
    blueprint: dict[str, Any]
    nlp_service: RelevanceScorer
    scoring_service: Annotator
    call_budget: CallBudget
    fetch_concurrency: int
    scoring_concurrency: int
    seed: int | None
    # The page transport the composition root built: the HTTP client, or a frozen site
    # for offline runs. The crawler owns it and closes it.
    fetcher: Fetcher
    status_reporter: StatusReporter

    @property
    def stop_conditions(self) -> dict[str, Any]:
        return resolved_stop_conditions(self.blueprint, self.config)

    @property
    def extraction(self) -> dict[str, Any] | None:
        extraction: dict[str, Any] | None = self.blueprint.get("extraction")
        return extraction

    @property
    def priority_strategy(self) -> str:
        return priority_strategy_name(self.blueprint, self.config)

    def rng(self, name: str) -> random.Random:
        """One independent stream per consumer, so adding a draw in one
        pipeline cannot shift another's sequence. Unseeded when no seed."""
        return random.Random(f"{self.seed}:{name}" if self.seed is not None else None)


def priority_strategy_name(blueprint: dict[str, Any], config: RuntimeConfig) -> str:
    """The blueprint's priority strategy, or the configured default."""
    name: str = blueprint["stop_conditions"].get(
        "priority_strategy", config.scoring_cascade.default_priority_strategy
    )
    return name


# Any: the conditions are JSON values from the blueprint (a JSON boundary).
def resolved_stop_conditions(blueprint: dict[str, Any], config: RuntimeConfig) -> dict[str, Any]:
    """The stop conditions a crawl runs with: the blueprint's, the schema defaults for what
    it omits, and the priority strategy it resolves to. The run manifest records these."""
    return {
        **stop_condition_defaults(),
        **blueprint["stop_conditions"],
        "priority_strategy": priority_strategy_name(blueprint, config),
    }


def _queue_size(bound: int | None) -> int:
    """A configured queue bound as asyncio's maxsize: None (no limit) is 0."""
    return bound or 0


Built = Mapping[str, CrawlStage]


def _logging(inputs: StageInputs, built: Built) -> CrawlStage:
    return CrawlLogSink(inputs.broker, inputs.crawl_id, log_root=inputs.paths.log_dir)


def _canonicalization(inputs: StageInputs, built: Built) -> CrawlStage:
    return CanonicalizeStage(inputs.crawl_id, inputs.broker, export_path=inputs.paths.export_dir)


def _debugging(inputs: StageInputs, built: Built) -> CrawlStage:
    settings = inputs.config.pipelines.debug_log
    return DebugLogSink(
        inputs.broker,
        inputs.crawl_id,
        enabled=inputs.config.observability.debug_enabled,
        max_queue_size=_queue_size(settings.max_queue_size),
        max_concurrency=settings.workers,
        debug_root=inputs.paths.debug_dir,
    )


def _processing(inputs: StageInputs, built: Built) -> CrawlStage:
    settings = inputs.config.pipelines.extract
    return ExtractStage(
        inputs.broker,
        inputs.extraction,
        max_concurrency=settings.workers,
        max_queue_size=_queue_size(settings.max_queue_size),
        link_context_length=inputs.config.nlp.link_context_length,
    )


def build_page_fetcher(fetch: FetchConfig) -> NetworkClient:
    """A new HTTP client for fetching pages; the caller closes it (`Crawler._run_session` does)."""
    return NetworkClient(
        fetch.http_total_timeout,
        fetch.http_connect_timeout,
        allow_private_addresses=fetch.allow_private_addresses,
        max_response_bytes=fetch.max_response_bytes,
    )


def _requests(inputs: StageInputs, built: Built) -> CrawlStage:
    fetch = inputs.config.fetch
    return FetchStage(
        inputs.broker,
        max_concurrency=inputs.fetch_concurrency,
        max_queue_size=_queue_size(inputs.config.pipelines.fetch.max_queue_size),
        fetcher=inputs.fetcher,
        min_delay=fetch.min_delay,
        user_agent=fetch.user_agent,
        respect_robots=fetch.respect_robots,
        rng=inputs.rng("requests"),
        jitter_max=fetch.jitter_max,
        robots_ttl=fetch.robots_ttl_seconds,
        backoff_start=fetch.backoff_start,
        max_backoff=fetch.backoff_max,
        backoff_growth=fetch.backoff_growth,
        backoff_success_decay=fetch.backoff_success_decay,
        backoff_failure_decay=fetch.backoff_failure_decay,
        extra_headers=fetch.extra_headers,
        accept=fetch.accept,
        accept_encoding=fetch.accept_encoding,
        accept_language=fetch.accept_language,
        page_budget=inputs.stop_conditions["max_nodes"],
        status_reporter=inputs.status_reporter,
    )


def _retry(inputs: StageInputs, built: Built) -> CrawlStage:
    settings = inputs.config.pipelines.retry
    retries = inputs.config.retries
    return RetryStage(
        inputs.storage,
        inputs.broker,
        requests_pipeline=built["requests"],
        max_queue_size=_queue_size(settings.max_queue_size),
        max_concurrency=settings.workers,
        max_request_retries=retries.max_request_retries,
        max_scoring_retries=retries.max_scoring_retries,
        retry_base_delay=retries.base_delay,
        retry_growth=retries.growth,
        empty_score_demotion=retries.empty_score_demotion,
        fetch_retry_demotion=retries.fetch_retry_demotion,
        fetch_status=cast(FetchStage, built["requests"]).status,
    )


def _scoring(inputs: StageInputs, built: Built) -> CrawlStage:
    cascade = inputs.config.scoring_cascade
    return ScoreStage(
        inputs.scoring_service,
        inputs.nlp_service,
        inputs.broker,
        low_threshold=cascade.low_threshold,
        high_threshold=cascade.high_threshold,
        high_score_llm_fraction=cascade.high_score_llm_fraction,
        low_score_sample_fraction=cascade.low_score_sample_fraction,
        high_score_random_fraction=cascade.high_score_random_fraction,
        max_queue_size=_queue_size(inputs.config.pipelines.score.max_queue_size),
        percentile_bucketing=cascade.percentile_bucketing,
        low_percentile=cascade.low_percentile,
        high_percentile=cascade.high_percentile,
        percentile_min_links=cascade.percentile_min_links,
        max_llm_links=cascade.max_llm_links_per_node,
        llm_batch_size=cascade.llm_batch_size,
        max_concurrency=inputs.scoring_concurrency,
        rng=inputs.rng("scoring"),
        budget_rng=inputs.rng("scoring_budget"),
        call_budget=inputs.call_budget,
    )


def _filtering(inputs: StageInputs, built: Built) -> CrawlStage:
    settings = inputs.config.pipelines.filter
    return FilterStage(
        inputs.broker,
        inputs.storage,
        max_concurrency=settings.workers,
        max_queue_size=_queue_size(settings.max_queue_size),
    )


def _priority(inputs: StageInputs, built: Built) -> CrawlStage:
    settings = inputs.config.pipelines.prioritize
    priority = inputs.config.priority
    strategy = inputs.priority_strategy
    return PrioritizeStage(
        inputs.storage,
        inputs.broker,
        nlp_bias=priority.nlp_bias,
        llm_bias=priority.llm_bias,
        strategy_name=strategy,
        max_queue_size=_queue_size(settings.max_queue_size),
        strategy_weights=getattr(priority, f"{strategy}_weights", None),
        max_concurrency=settings.workers,
    )


def _transformation(inputs: StageInputs, built: Built) -> CrawlStage:
    settings = inputs.config.pipelines.transform
    return TransformStage(
        inputs.broker,
        inputs.extraction,
        max_queue_size=_queue_size(settings.max_queue_size),
        max_concurrency=settings.workers,
    )


def _storage(inputs: StageInputs, built: Built) -> CrawlStage:
    settings = inputs.config.pipelines.storage
    return StorageSink(
        inputs.storage,
        inputs.broker,
        max_queue_size=_queue_size(settings.max_queue_size),
        max_concurrency=settings.workers,
        max_depth=inputs.stop_conditions["max_depth"],
    )


def _exporting(inputs: StageInputs, built: Built) -> CrawlStage:
    return ExportSink(
        inputs.crawl_id,
        inputs.blueprint.get("blueprint_id"),
        inputs.blueprint,
        inputs.broker,
        db_path=inputs.paths.items_db,
        batch_size=inputs.config.export.batch_size,
        status_reporter=inputs.status_reporter,
    )


def _stopping(inputs: StageInputs, built: Built) -> CrawlStage:
    conditions = inputs.stop_conditions
    return StopController(
        inputs.broker,
        StopConditions(
            max_nodes=conditions["max_nodes"],
            max_duration=conditions["max_duration"],
            no_progress_timeout=conditions["no_progress_timeout"],
            target_url=conditions["stop_url"],
            frontier_idle=_frontier_probe(inputs.broker, built),
        ),
        check_interval=inputs.config.run.stop_check_interval,
    )


def _frontier_probe(broker: EventBroker, built: Built) -> Callable[[], bool]:
    """A check that no event is on the bus or being handled and no stage that feeds the
    frontier holds work. The stages are checked once, here, so a stage that cannot report
    pending work fails the build and not the stop controller's timer."""
    trackers: list[WorkTracker] = []
    for spec in STAGES:
        if not spec.feeds_frontier:
            continue
        stage = built[spec.key]
        if not isinstance(stage, WorkTracker):
            raise TypeError(
                f"{type(stage).__name__} feeds the frontier but reports no pending work; "
                "give it has_pending_work or set feeds_frontier=False on its StageSpec"
            )
        trackers.append(stage)
    return lambda: broker.is_idle and not any(stage.has_pending_work for stage in trackers)


@dataclass(frozen=True)
class StageSpec:
    key: str
    # The `pipelines.<setting>` its workers and queue bound come from; None
    # for stages without one.
    setting: str | None
    build: Callable[[StageInputs, Built], CrawlStage]
    # True unless the stage only records the crawl (a sink) or is the stop controller itself.
    # The stop controller treats the frontier as drained when no stage that feeds it holds
    # work, so a new stage counts by default and must opt out to be left out.
    feeds_frontier: bool = True


# Build, subscription and start order. A builder may use any stage above it.
STAGES: tuple[StageSpec, ...] = (
    StageSpec("logging", None, _logging, feeds_frontier=False),
    StageSpec("canon", None, _canonicalization, feeds_frontier=False),
    StageSpec("debug", "debug_log", _debugging, feeds_frontier=False),
    StageSpec("processing", "extract", _processing),
    StageSpec("requests", "fetch", _requests),
    StageSpec("retry", "retry", _retry),
    StageSpec("scoring", "score", _scoring),
    StageSpec("filtering", "filter", _filtering),
    StageSpec("priority", "prioritize", _priority),
    StageSpec("transformation", "transform", _transformation),
    StageSpec("storage", "storage", _storage),
    StageSpec("exporting", None, _exporting, feeds_frontier=False),
    StageSpec("stopping", None, _stopping, feeds_frontier=False),
)


def build_stages(inputs: StageInputs) -> dict[str, CrawlStage]:
    """Every stage, keyed and ordered as in `STAGES`."""
    built: dict[str, CrawlStage] = {}
    for spec in STAGES:
        built[spec.key] = spec.build(inputs, built)
    return built
