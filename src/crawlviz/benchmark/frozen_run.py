"""One run of the real crawl stages over recorded pages.

Wired like the crawler's stage registry (crawlviz.crawl.stages.build_stages) at
concurrency 1, so the visit order is deterministic for a seed. Only the stages
a visit order needs are built: fetch, extract, filter, transform, storage,
score, prioritize and retry.
"""

import asyncio
import logging
import random
import time
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import asdict, dataclass, field
from typing import Any, Protocol, cast

from crawlviz.benchmark.graph import BASE_URL, CrawlSite
from crawlviz.benchmark.lockstep import (
    BudgetGate,
    LockstepFetcher,
    NoJitter,
    ParkingScoring,
    QuietQueue,
    ScoringQueue,
)
from crawlviz.benchmark.run_health import HealthMonitor, RunHealth, assess
from crawlviz.config import NLP_HIGH_PERCENTILE, NLP_LOW_PERCENTILE, PERCENTILE_MIN_LINKS
from crawlviz.config.runtime_config import PipelinesConfig
from crawlviz.crawl import EventBroker
from crawlviz.events import (
    Annotator,
    CrawlStage,
    EventConsumer,
    NodeAddedEvent,
    RelevanceScorer,
    StopCrawlEvent,
)
from crawlviz.extract import ExtractStage, FilterStage, TransformStage
from crawlviz.fetch import FetchConfig, FetchStage, RetryConfig, RetryStage
from crawlviz.llm import CallBudget
from crawlviz.nlp import NlpConfig
from crawlviz.priority import (
    DEFAULT_PRIORITY_STRATEGY,
    PrioritizeStage,
    PriorityConfig,
    StrategyFn,
)
from crawlviz.shared import Domain, Node
from crawlviz.storage import Storage, StorageSink

DIRECT_TARGET = 2  # the label of a page about the topic itself

EXTRACTION: dict[str, Any] = {"mode": "document", "fields": {}}  # Any: blueprint JSON

# Every similarity score lies between these, so with them no link is dropped or trusted.
BELOW_EVERY_SCORE = -1.0
ABOVE_EVERY_SCORE = 2.0

# Recorded pages come from memory: no host to spare and no robots.txt to ask for.
FROZEN_SITE_FETCH = FetchConfig(min_delay=0, respect_robots=False)

# The stages between fetching and scoring have as many workers as in a crawl.
WORKERS = PipelinesConfig()

POLL_SECONDS = 0.02
STARTUP_SECONDS = 0.05  # lets the stages subscribe their workers before the seed page
SHUTDOWN_SECONDS = 2.0
# An empty, quiet frontier has to stay so this long: it rides out the hop between a
# node leaving the queue and its fetch starting.
EMPTY_FRONTIER_SECONDS = 0.5
SEED_PRIORITY = 0.01


class ExtraComponent(Protocol):
    """A component a run subscribes like a pipeline (an observer, a test listener): it is
    started with the stages and hears the events its ``handlers`` name. It must not change
    the pages the run visits."""

    # Any: each component handles its own event types.
    @property
    def handlers(self) -> Mapping[type, Callable[[Any], Awaitable[None]]]: ...

    async def start(self) -> None: ...

    async def put(self, event: Any) -> None: ...


@dataclass
class RunResult:
    policy: str
    visited: list[str]  # page names in fetch order
    labels: list[int]  # graded label (0/1/2) of each visited page
    health: RunHealth = field(default_factory=RunHealth)
    wall_seconds: float = 0.0
    rate_limit_seconds: float = 0.0  # wall time spent waiting on pacing or a 429; not idle time
    # Bucketing in force: mode, absolute and percentile values.
    thresholds: dict[str, str | float] = field(default_factory=dict)
    # Requests for pages outside the frozen graph (graph.ABSENT_PAGE_HITS).
    absent_page_hits: int = 0

    def harvest(self, k: int) -> float:
        """Share of the first k fetched pages that are relevant (label >= 1)."""
        labels = self.labels[:k]
        return self.found(k) / len(labels) if labels else 0.0

    def found(self, k: int) -> int:
        """Relevant pages (label >= 1) among the first k fetched."""
        return sum(1 for v in self.labels[:k] if v >= 1)

    def found_direct(self, k: int) -> int:
        """Direct targets (label 2) among the first k fetched."""
        return sum(1 for v in self.labels[:k] if v == DIRECT_TARGET)


@dataclass(frozen=True)
class Buckets:
    """Which links the LLM scores, which are trusted and which are dropped.

    The names are ScoreStage's own arguments. The defaults admit every link and send
    all of them to the scoring service.
    """

    low_threshold: float = BELOW_EVERY_SCORE
    high_threshold: float = ABOVE_EVERY_SCORE
    high_score_llm_fraction: float = 0.0
    low_score_sample_fraction: float = 0.0
    high_score_random_fraction: float = 0.0
    percentile_bucketing: bool = False
    low_percentile: float = NLP_LOW_PERCENTILE
    high_percentile: float = NLP_HIGH_PERCENTILE
    max_llm_links: int | None = None
    llm_batch_size: int | None = None

    def record(self) -> dict[str, str | float]:
        """The bucketing for the run's record, absolute and percentile values both."""
        if self.percentile_bucketing:
            mode = "percentile"
        elif self.low_threshold <= BELOW_EVERY_SCORE and self.high_threshold >= ABOVE_EVERY_SCORE:
            mode = "none"  # every link is admitted (baselines, llm_all)
        else:
            mode = "absolute"
        return {
            "mode": mode,
            "low": self.low_threshold,
            "high": self.high_threshold,
            "low_percentile": self.low_percentile,
            "high_percentile": self.high_percentile,
        }


def scoring_settings(buckets: Buckets, seed: int) -> dict[str, Any]:  # Any: ScoreStage's arguments
    """How a run with this seed sets up its ``ScoreStage``."""
    return {
        "percentile_min_links": PERCENTILE_MIN_LINKS,
        "max_concurrency": 1,
        "rng": random.Random(f"{seed}:scoring"),
        "budget_rng": random.Random(f"{seed}:scoring_budget"),
        **asdict(buckets),
    }


@dataclass(frozen=True)
class LinkRanking:
    """How a run ranks links: who scores them, which reach the LLM, what orders them."""

    annotator: Annotator
    scorer: RelevanceScorer
    strategy: StrategyFn
    buckets: Buckets = Buckets()
    call_budget: CallBudget | None = None  # None asks the LLM without a limit


@dataclass(frozen=True)
class RunSettings:
    label: str
    budget: int  # pages to fetch, the seed page included
    seed: int = 0
    # Any: the blueprint's extraction block, JSON checked by the config schema.
    extraction: dict[str, Any] = field(default_factory=lambda: EXTRACTION)
    lockstep: bool = True
    retry_base_delay: float = 0.01
    idle_limit: float = 0.5  # seconds without a new page or answer before the run gives up
    extra_components: Sequence[ExtraComponent] = ()


@dataclass(frozen=True)
class LlmActivity:
    """What the run loop asks about the LLM while it waits. The defaults describe none."""

    rate_limited: Callable[[], bool] = lambda: False
    answers: Callable[[], int] = lambda: 0  # so far; a new one is progress, like a new page
    budget_gate: BudgetGate | None = None


class FrozenRun:
    """The stages of one run, wired and ready; ``run`` may be called once."""

    def __init__(
        self,
        graph: CrawlSite,
        settings: RunSettings,
        ranking: LinkRanking,
        llm: LlmActivity | None = None,
    ):
        self._graph, self._settings, self._ranking = graph, settings, ranking
        self._llm = llm or LlmActivity()
        self._fetcher = graph.fetcher()
        if self._llm.budget_gate is not None:
            self._llm.budget_gate.fetched = self._pages_fetched
        self._broker, self._storage = EventBroker(), Storage()
        self._domain = Domain("frozen", BASE_URL, ".//a")
        self._storage.add_domain(self._domain)
        self._monitor = HealthMonitor()
        self._build_stages()
        self._subscribe()

    def _build_stages(self) -> None:
        settings, broker = self._settings, self._broker
        gated = LockstepFetcher(self._fetcher, self._pages_fetched, settings.budget)
        self._requests = FetchStage(
            broker,
            gated if settings.lockstep else self._fetcher,
            FROZEN_SITE_FETCH,
            max_concurrency=1,
            rng=NoJitter(),
        )
        self._scoring = ParkingScoring(
            self._ranking.annotator,
            self._ranking.scorer,
            broker,
            **scoring_settings(self._ranking.buckets, settings.seed),
            call_budget=self._ranking.call_budget,
        )
        self._retry = RetryStage(
            broker,
            RetryConfig(base_delay=settings.retry_base_delay),
            max_concurrency=WORKERS.retry.workers,
            requests_pipeline=self._requests,
        )
        self._priority = PrioritizeStage(
            broker,
            PriorityConfig(),
            strategy_name=DEFAULT_PRIORITY_STRATEGY,
            max_concurrency=WORKERS.prioritize.workers,
        )
        self._priority.strategy = self._ranking.strategy  # not registered: the registry is global
        self._between = [
            ExtractStage(
                broker,
                settings.extraction,
                max_concurrency=WORKERS.extract.workers,
                link_context_length=NlpConfig().link_context_length,
            ),
            FilterStage(broker, self._storage, max_concurrency=WORKERS.filter.workers),
            TransformStage(broker, settings.extraction, max_concurrency=WORKERS.transform.workers),
            StorageSink(self._storage, broker, max_concurrency=WORKERS.storage.workers),
        ]
        if settings.lockstep:
            gated.quiet = self._quiet
            self._requests.queue = QuietQueue(self._quiet)
            self._scoring.queue = ScoringQueue(self._others_idle)

    def _subscribe(self) -> None:
        """Each stage hears the events it names, in this order: the stages, the extra
        components, the health monitor, then retry."""
        stages: list[CrawlStage] = [
            self._requests,
            *self._between,
            self._scoring,
            self._priority,
        ]
        for stage in stages:
            self._broker.subscribe(stage, stage.event_types)
        for component in self._settings.extra_components:
            # The broker only calls put(); the events come from the component's handlers.
            self._broker.subscribe(cast(EventConsumer, component), list(component.handlers))
        self._broker.subscribe(self._monitor, self._monitor.event_types)
        self._broker.subscribe(self._retry, self._retry.event_types)
        self._starts = [
            self._broker.start,
            *(stage.start for stage in stages),
            self._retry.start,
            *(component.start for component in self._settings.extra_components),
        ]

    def _pages_fetched(self) -> int:
        return len(self._fetcher.fetched)

    def _others_idle(self) -> bool:
        """Nothing is in flight outside fetching and scoring."""
        return self._broker.is_idle and not any(
            stage.has_pending_work for stage in (*self._between, self._priority, self._retry)
        )

    def _quiet(self) -> bool:
        return self._others_idle() and (not self._scoring.has_pending_work or self._scoring.parked)

    def _frontier_empty(self) -> bool:
        return (
            self._requests.queue.empty()
            and not self._scoring.has_pending_work
            and not self._retry.has_pending_work
        )

    async def run(self) -> RunResult:
        """Fetch up to the budget, or until nothing new has happened for a while."""
        root = logging.getLogger()
        root.addHandler(self._monitor.errors)
        started = time.monotonic()
        try:
            tasks = [asyncio.create_task(start()) for start in self._starts]
            await asyncio.sleep(STARTUP_SECONDS)
            await self._add_seed_page()
            rate_limit_seconds = await self._wait_for_the_end()
            # Asked before stopping, which cancels open calls and so clears pending work.
            frontier_empty = self._frontier_empty()
            await self._stop(tasks)
        finally:
            root.removeHandler(self._monitor.errors)
        return self._result(time.monotonic() - started, rate_limit_seconds, frontier_empty)

    async def _add_seed_page(self) -> None:
        node = Node(
            self._storage.next_id(),
            url=f"{BASE_URL}/{self._graph.seed}",
            domain=self._domain,
            priority=SEED_PRIORITY,
        )
        self._storage.add_node(node)
        await self._broker.emit(NodeAddedEvent(correlation_id=str(node.get_id()), node=node))

    async def _wait_for_the_end(self) -> float:
        """Returns the seconds spent waiting out rate limits."""
        settings = self._settings
        progress, idle, empty_for, rate_limit_wait = (0, 0), 0.0, 0.0, 0.0
        while (
            self._pages_fetched() < settings.budget
            and idle < settings.idle_limit
            and empty_for < EMPTY_FRONTIER_SECONDS
        ):
            await asyncio.sleep(POLL_SECONDS)
            now = (self._pages_fetched(), self._llm.answers())
            if self._llm.rate_limited():
                # Waiting out a rate limit is neither progress nor a stall: the
                # idle clock stops and the time is counted on its own.
                rate_limit_wait += POLL_SECONDS
            else:
                idle = idle + POLL_SECONDS if now == progress else 0.0
            progress = now
            # In lockstep an empty, quiet frontier is final: the next fetch would
            # have to come from it.
            finished = settings.lockstep and self._quiet() and self._frontier_empty()
            empty_for = empty_for + POLL_SECONDS if finished else 0.0
        return rate_limit_wait

    async def _stop(self, tasks: list[asyncio.Task[None]]) -> None:
        await self._broker.emit(StopCrawlEvent("NO_PROGRESS", len(self._storage.nodes), 0, 0.0))
        _, pending = await asyncio.wait(tasks, timeout=SHUTDOWN_SECONDS)
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)

    def _result(
        self, wall_seconds: float, rate_limit_seconds: float, frontier_empty: bool
    ) -> RunResult:
        budget, fetched = self._settings.budget, self._fetcher.fetched
        visited = fetched[:budget]
        return RunResult(
            self._settings.label,
            visited,
            [self._graph.label(page) for page in visited],
            assess(budget, fetched, self._monitor, self._retry, frontier_empty),
            wall_seconds=wall_seconds,
            rate_limit_seconds=rate_limit_seconds,
            absent_page_hits=self._fetcher.absent_hits,
            thresholds=self._ranking.buckets.record(),
        )
