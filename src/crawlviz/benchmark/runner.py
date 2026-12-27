"""Runs one policy, or the cascade, on one frozen graph through the real stages.

In ``run_policy`` the score stage's LLM call is a no-op and there are no
embeddings, so every link is ranked by the policy's own score. ``run_cascade``
runs the embeddings, the topic expansion and the LLM scoring as a crawl would.
``frozen_run`` holds the run itself, ``lockstep`` what makes it repeatable and
``run_health`` whether it counts.
"""

import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from crawlviz.benchmark.frozen_run import (
    ABOVE_EVERY_SCORE,
    BELOW_EVERY_SCORE,
    Buckets,
    ExtraComponent,
    FrozenRun,
    LinkRanking,
    LlmActivity,
    RunResult,
    RunSettings,
)
from crawlviz.benchmark.graph import CrawlSite
from crawlviz.benchmark.lockstep import BudgetGate, CountedFlush
from crawlviz.benchmark.policies import POLICIES
from crawlviz.config import (
    MAX_LLM_LINKS_PER_NODE,
    NLP_HIGH_PERCENTILE,
    NLP_LOW_PERCENTILE,
    NLP_PERCENTILE_BUCKETING,
    runtime_config,
)
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.events import Annotator, LlmSender, RelevanceScorer
from crawlviz.llm import CallBudget
from crawlviz.nlp import BaseEmbeddingEngine, BufferManager, NLPService, SpaceUpdater
from crawlviz.priority import StrategyFn, get_strategy
from crawlviz.scoring import ScoringService
from crawlviz.shared import Link, Node

MAX_PERCENTILE = 100

ARMS = ("cascade", "llm_all", "no_llm")
# Scored pages between two commits of the space's growth.
FLUSH_EVERY = 8

# The cascade runs with the production retry stage's own backoff
# (RetryStage default: 2s, doubling, 3 scoring retries). Rate limits are
# absorbed upstream by PacedLlm, so a retry here means the LLM stage itself
# failed. The idle limit only has to outlast one slow LLM call plus backoff:
# time spent waiting on a rate limit does not count towards it (the run loop
# pauses its idle clock while the LLM wrapper reports ``waiting``).
RETRY_BASE_DELAY = 2.0
IDLE_LIMIT = 120.0


def rank_by_nlp_score(node: Node, link: Link, nlp_bias: float, llm_bias: float) -> float:
    return link._nlp_score


class NoLlm:
    """Scoring service that leaves every link without an LLM score."""

    async def score_links(self, node: Node, links: list[Link]) -> list[Link]:
        return links


TOPIC_WORD = re.compile(r"\w")


def require_topic(topic: str, allow_empty: bool = False) -> None:
    """Refuse a topic with no word character unless the caller allows it.

    Such a topic embeds to an all-zero vector, which makes ``novelty_injection``
    NaN and gives every link priority 0, so the run would measure insertion order, not the method.
    """
    if allow_empty or TOPIC_WORD.search(topic or ""):
        return
    raise ValueError(
        f"The graph's topic {topic!r} has no word in it, so the cascade has nothing to "
        "score links against. Set the topic when labelling the graph "
        "(crawlviz.benchmark.label --topic) or in the graph file's 'topic' field."
    )


async def run_policy(
    graph: CrawlSite,
    policy: str,
    budget: int,
    seed: int = 0,
    lockstep: bool = True,
    extra_components: Sequence[ExtraComponent] = (),
) -> RunResult:
    """Fetch up to `budget` pages (the seed counts) starting from graph.seed.

    ``extra_components`` are subscribed like pipelines, after the stage pipelines
    and before the health monitor (see ``frozen_run.FrozenRun``); observers such as
    the behaviour pins use it.
    """
    settings = RunSettings(
        policy, budget, seed, lockstep=lockstep, extra_components=extra_components
    )
    # The default buckets admit every link: a ranking baseline must not inherit the
    # cascade's bucketing, which drops low-NLP links before they reach the frontier.
    ranking = LinkRanking(NoLlm(), POLICIES[policy](graph, seed), rank_by_nlp_score)
    return await FrozenRun(graph, settings, ranking).run()


def _with_llm_weight(strategy: StrategyFn, llm_weight: float) -> StrategyFn:
    """The strategy with another share of the LLM's score; a link without one ranks as before."""

    def weighed(node: Node, link: Link, nlp_bias: float, llm_bias: float) -> float:
        if link.score is None:
            return strategy(node, link, nlp_bias, llm_bias)
        return strategy(node, link, 1 - llm_weight, llm_weight)

    return weighed


def _cascade_buckets(
    config: RuntimeConfig,
    thresholds: tuple[float | None, float | None],
    percentiles: tuple[float | None, float | None],
) -> Buckets:
    """The default settings' bucketing, with the thresholds or percentiles given instead."""
    low, high = thresholds
    low_pct, high_pct = percentiles
    absolute = low is not None or high is not None
    if absolute and (low_pct is not None or high_pct is not None):
        raise ValueError(
            "absolute thresholds and percentiles are different bucketing modes; give one"
        )
    cascade = config.scoring_cascade
    buckets = Buckets(
        low_threshold=cascade.low_threshold if low is None else low,
        high_threshold=cascade.high_threshold if high is None else high,
        high_score_llm_fraction=cascade.high_score_llm_fraction,
        low_score_sample_fraction=cascade.low_score_sample_fraction,
        high_score_random_fraction=cascade.high_score_random_fraction,
        percentile_bucketing=NLP_PERCENTILE_BUCKETING and not absolute,
        low_percentile=NLP_LOW_PERCENTILE if low_pct is None else low_pct,
        high_percentile=NLP_HIGH_PERCENTILE if high_pct is None else high_pct,
        max_llm_links=MAX_LLM_LINKS_PER_NODE,
    )
    if not 0 <= buckets.low_percentile < buckets.high_percentile <= MAX_PERCENTILE:
        raise ValueError(
            f"low_pct ({buckets.low_percentile}) must be below high_pct "
            f"({buckets.high_percentile}), within 0..100"
        )
    if buckets.low_threshold >= buckets.high_threshold:
        raise ValueError(
            f"low ({buckets.low_threshold}) must be below high ({buckets.high_threshold})"
        )
    return buckets


def _arm_buckets(arm: str, cascade: Buckets) -> Buckets:
    """The cascade's buckets as the arm changes them (the arms: see ``run_cascade``)."""
    if arm == "cascade":
        return cascade
    no_sampling = replace(
        cascade,
        high_score_llm_fraction=0.0,
        low_score_sample_fraction=0.0,
        high_score_random_fraction=0.0,
        max_llm_links=None,
    )
    if arm == "no_llm":
        return no_sampling
    return replace(
        no_sampling,
        low_threshold=BELOW_EVERY_SCORE,
        high_threshold=ABOVE_EVERY_SCORE,
        percentile_bucketing=False,
        llm_batch_size=MAX_LLM_LINKS_PER_NODE,
    )


async def _start_embeddings(
    config: RuntimeConfig,
    topic: str,
    llm: LlmSender,
    expansion: dict[str, Any],  # Any: blueprint JSON
    store_dir: str | Path,
    engine: BaseEmbeddingEngine | None,
    flush_every: int,
) -> tuple[RelevanceScorer, NLPService]:
    embeddings = config.embeddings
    buffer_manager = BufferManager(max_size=embeddings.buffer_max_size)
    nlp = NLPService(
        blueprint_id="benchmark",
        target_topic=topic,
        llm_handler=llm,
        expansion_config=expansion,
        embeddings=embeddings,
        settings=config.nlp,
        engine=engine,
        store_base_dir=str(store_dir),
        persist_space=False,
        buffer_manager=buffer_manager,
    )
    await nlp.start()
    # SpaceUpdater is never started: its wall-clock timer would change the
    # semantic space at a moment that depends on machine speed. Growth is
    # committed after every `flush_every` scored nodes instead.
    updater = SpaceUpdater(
        nlp_service=nlp,
        buffer_manager=buffer_manager,
        flush_interval=embeddings.flush_interval_seconds,
        flush_threshold=embeddings.flush_threshold,
    )
    return CountedFlush(nlp, updater, flush_every), nlp


@dataclass(frozen=True)
class CascadeRanking:
    """How an arm of the cascade ranks links, and the service that holds its semantic space."""

    links: LinkRanking
    nlp: NLPService

    def asking(self, annotator: Annotator) -> "CascadeRanking":
        """The same ranking with another source of LLM scores."""
        return replace(self, links=replace(self.links, annotator=annotator))


async def cascade_ranking(
    topic: str,
    llm: LlmSender,
    expansion: dict[str, Any],  # Any: blueprint JSON
    scoring_strategy: str,
    model: tuple[str, str],
    store_dir: str | Path,
    flush_every: int = FLUSH_EVERY,
    arm: str = "cascade",
    thresholds: tuple[float | None, float | None] = (None, None),
    percentiles: tuple[float | None, float | None] = (None, None),
    engine: BaseEmbeddingEngine | None = None,
    llm_weight: float | None = None,
    scoring_task: str | None = None,
    low_sample: float | None = None,
    high_checked: float | None = None,
) -> CascadeRanking:
    """What ``run_cascade`` ranks links with, its space built. The arguments are the same;
    ``thresholds`` and ``percentiles`` are its low and high ones."""
    if arm not in ARMS:
        raise ValueError(f"unknown arm {arm!r}; expected one of {ARMS}")
    if arm != "cascade" and any(cut is not None for cut in (*thresholds, *percentiles)):
        raise ValueError("low/high and low_pct/high_pct only apply to the cascade arm")
    for name, share in (("low_sample", low_sample), ("high_checked", high_checked)):
        if share is not None and (arm != "cascade" or not 0 <= share <= 1):
            raise ValueError(f"{name} ({share}) is a share, 0 to 1, of the cascade arm only")
    config = runtime_config.default_runtime_config()
    buckets = _arm_buckets(arm, _cascade_buckets(config, thresholds, percentiles))
    if low_sample is not None:
        buckets = replace(buckets, low_score_sample_fraction=low_sample)
    if high_checked is not None:
        buckets = replace(buckets, high_score_llm_fraction=high_checked)
    scorer, nlp = await _start_embeddings(
        config, topic, llm, expansion, store_dir, engine, flush_every
    )
    annotator: Annotator = NoLlm()
    if arm != "no_llm":
        service = ScoringService(llm, topic, scoring_strategy, *model)
        if scoring_task is not None:
            service.prompt_builder.task = scoring_task
        annotator = service
    strategy = get_strategy(config.scoring_cascade.default_priority_strategy)
    if llm_weight is not None:
        strategy = _with_llm_weight(strategy, llm_weight)
    return CascadeRanking(LinkRanking(annotator, scorer, strategy, buckets), nlp)


async def run_cascade(
    graph: CrawlSite,
    budget: int,
    seed: int,
    llm: LlmSender,
    extraction: dict[str, Any],  # Any: blueprint JSON
    expansion: dict[str, Any],
    scoring_strategy: str,
    model: tuple[str, str],
    store_dir: str | Path,
    flush_every: int = FLUSH_EVERY,
    lockstep: bool = True,
    arm: str = "cascade",
    low: float | None = None,
    high: float | None = None,
    low_pct: float | None = None,
    high_pct: float | None = None,
    extra_components: Sequence[ExtraComponent] = (),
    allow_empty_topic: bool = True,
    engine: BaseEmbeddingEngine | None = None,
    llm_weight: float | None = None,
    scoring_task: str | None = None,
    on_space: Callable[[NLPService], None] | None = None,
    call_budget: CallBudget | None = None,
    low_sample: float | None = None,
    high_checked: float | None = None,
) -> RunResult:
    """The real cascade (embedding model, topic expansion, LLM scoring,
    bucketing, priority strategy) on a frozen graph. `llm` is anything with
    ``send(context)``; wrap the real handler in ``CachedLlm`` so a rerun is
    free and repeatable. Cascade settings come from the default runtime
    config, as a normal crawl would use them.

    ``arm`` picks the experiment:

    * ``cascade``: the production cascade.
    * ``llm_all``: every discovered link goes to the LLM, with the cascade's
      prompt and batch size (``MAX_LLM_LINKS_PER_NODE`` links per call) and no
      embedding-based bucketing. NLP scores are still computed, because the
      priority strategy blends them, but they decide nothing about who is sent.
    * ``no_llm``: embedding scores only. No scoring call is made and no
      expansion is learned from answers. The topic basis comes from ``llm``
      (the caller replays the cascade's recorded expansion), so it is the
      same as the cascade's.

    ``low_pct`` / ``high_pct`` replace the percentiles (20 / 75) of the
    default percentile bucketing, which stays on.

    ``low`` / ``high`` replace the absolute bucketing thresholds. The
    percentile bucketing the cascade normally uses would make them inert for
    nodes with enough links, so giving either switches it off.

    ``extra_components`` are subscribed like pipelines, after the stage pipelines
    and before the health monitor (see ``frozen_run.FrozenRun``); observers such as the behaviour
    pins use it.

    ``engine`` replaces the embedding engine of the default settings, for a site whose
    language that model does not know.

    ``llm_weight`` (0 to 1) replaces the share of the LLM's score in the priority of a link
    the LLM scored; the embeddings have the rest. With 1 the LLM decides alone.
    ``scoring_task`` replaces what the scoring prompt asks for (``PromptBuilder.task``).

    ``on_space`` is given the service that holds the space before the first page, for a study
    that notes how the space grows. It must only read.
    ``call_budget`` limits the calls that score links, as in a crawl; the topic expansion is
    not counted.

    ``low_sample`` (0 to 1) replaces the share of the lowest-ranked links the cascade keeps at
    random instead of dropping them.
    ``high_checked`` (0 to 1) replaces the share of the highest-ranked links the LLM scores too,
    instead of trusting them on the embeddings alone. The cap on links per page stays.

    With ``allow_empty_topic=False`` a graph whose topic has no word character
    is refused (see ``require_topic``). The default is True only until the
    lockstep pin, which runs the untopical synthetic graph to check wiring,
    passes it explicitly; then the default becomes False.
    """
    require_topic(graph.topic, allow_empty=allow_empty_topic)
    gate = BudgetGate(llm, budget)
    ranking = await cascade_ranking(
        graph.topic,
        gate,
        expansion,
        scoring_strategy,
        model,
        store_dir,
        flush_every,
        arm,
        (low, high),
        (low_pct, high_pct),
        engine,
        llm_weight,
        scoring_task,
        low_sample,
        high_checked,
    )
    if on_space is not None:
        on_space(ranking.nlp)
    settings = RunSettings(
        arm,
        budget,
        seed,
        extraction=extraction,
        lockstep=lockstep,
        retry_base_delay=RETRY_BASE_DELAY,
        idle_limit=IDLE_LIMIT,
        extra_components=extra_components,
    )
    activity = LlmActivity(
        rate_limited=lambda: bool(getattr(llm, "waiting", False)),
        answers=lambda: getattr(llm, "hits", 0) + getattr(llm, "misses", 0),
        budget_gate=gate,
    )
    links = replace(ranking.links, call_budget=call_budget)
    return await FrozenRun(graph, settings, links, activity).run()
