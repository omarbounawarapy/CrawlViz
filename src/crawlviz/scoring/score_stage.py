import asyncio
import logging
import math
import random
from typing import Any

from crawlviz.events import (
    Annotator,
    BasePipeline,
    EmptyScoreResultsEvent,
    HighScoreLinksEvent,
    LinksScoredEvent,
    LowScoreLinksEvent,
    NodeAddedEvent,
    NoLinksToScoreEvent,
    RelevanceScorer,
    ScoreRescheduledEvent,
    ScoringCompletedEvent,
    ScoringEnqueuedEvent,
    ScoringFailedEvent,
    ScoringInputSnapshotEvent,
    ScoringStartedEvent,
)
from crawlviz.llm import AnswerNotRecordedError, CallBudget
from crawlviz.scoring.link_buckets import (
    draw_at_random,
    percentile_cut_offs,
    ranking_score,
    rounded_budget,
    split_by_score,
)
from crawlviz.shared import (
    EventEmitter,
    FrontierQueue,
    Link,
    Node,
    bind_node,
    redact_bounded_text,
    safe_error_message,
)

logger = logging.getLogger(__name__)


def link_records(links: list[Link]) -> list[dict[str, Any]]:
    """Plain-value snapshot of links at decision time."""
    return [
        {
            "url": link.url,
            "score": link.score,
            "nlp_score": getattr(link, "_nlp_score", 0.0),
        }
        for link in links
    ]


class ScoreStage(BasePipeline):
    """Runs the two-stage NLP -> LLM relevance cascade for a node's links.

    Every link gets a cheap NLP similarity score first (report section
    0.13, "Evaluation multi-etapes"). ``bucket_links`` then decides,
    per score bucket, which links are worth the more expensive LLM call
    and which can be trusted or dropped outright.
    """

    def __init__(
        self,
        scoring_service: Annotator,
        nlp_service: RelevanceScorer,
        event_broker: EventEmitter,
        low_threshold: float,
        high_threshold: float,
        high_score_llm_fraction: float,
        low_score_sample_fraction: float,
        high_score_random_fraction: float,
        max_queue_size: int = 0,
        max_concurrency: int = 1,
        percentile_bucketing: bool = False,
        low_percentile: float = 20.0,
        high_percentile: float = 75.0,
        percentile_min_links: int = 10,
        max_llm_links: int | None = None,
        llm_batch_size: int | None = None,
        rng: random.Random | None = None,
        budget_rng: random.Random | None = None,
        call_budget: CallBudget | None = None,
    ):
        super().__init__(max_concurrency=max_concurrency)
        self.rng = rng if rng is not None else random.Random()
        # Its own stream, so how budgets round never changes which links are drawn.
        self.budget_rng = budget_rng if budget_rng is not None else random.Random()
        self.percentile_bucketing = percentile_bucketing
        self.low_percentile = low_percentile
        self.high_percentile = high_percentile
        self.percentile_min_links = percentile_min_links
        self.max_llm_links = max_llm_links
        # When set, links bound for the LLM go out in calls of at most this
        # many, in link order, instead of one call per node.
        self.llm_batch_size = llm_batch_size
        # Per-crawl cap shared by every scoring worker; None means no cap.
        self.call_budget = call_budget
        self.event_broker = event_broker
        self.scoring_service = scoring_service
        self.nlp_service = nlp_service
        self.low_threshold = low_threshold
        self.high_threshold = high_threshold
        self.high_score_llm_fraction = high_score_llm_fraction
        self.low_score_sample_fraction = low_score_sample_fraction
        self.high_score_random_fraction = high_score_random_fraction
        self.queue = FrontierQueue(maxsize=max_queue_size)
        self._stopping = asyncio.Event()

        self.handlers = {
            NodeAddedEvent: self._on_node_added,
            ScoreRescheduledEvent: self._on_node_added,
        }

    async def stop(self) -> None:
        # A worker parked on node.ready would never reach the sentinel,
        # and the events that resolve it are dropped once the crawl stops.
        self._stopping.set()
        await super().stop()

    async def _await_ready(self, node: Node) -> bool | None:
        """node.ready, or None if the crawl stops first."""
        if node.ready.done():
            return node.ready.result()
        stopped: asyncio.Future[bool] = asyncio.ensure_future(self._stopping.wait())
        try:
            both: set[asyncio.Future[bool]] = {node.ready, stopped}
            await asyncio.wait(both, return_when=asyncio.FIRST_COMPLETED)
        finally:
            stopped.cancel()  # never cancel node.ready: others wait on it
        return node.ready.result() if node.ready.done() else None

    # =========================================================
    # ENTRY POINT
    # =========================================================
    async def put(self, event: NodeAddedEvent) -> None:
        await self.handlers[type(event)](event)

    # =========================================================
    # HANDLER (ENQUEUE TRACE)
    # =========================================================
    async def _on_node_added(self, event: NodeAddedEvent) -> None:
        await self.event_broker.emit(
            ScoringEnqueuedEvent(
                correlation_id=str(event.node.get_id()),
                node_id=str(event.node.get_id()),
                queue_size=self.queue.qsize(),
            )
        )

        await self.queue.put(event.node)

    # =========================================================
    # PROCESS ONE QUEUED NODE (FULL DECISION TRACE)
    # =========================================================
    async def _process(self, node: Node, worker_id: int) -> None:
        bind_node(str(node.get_id()))
        try:
            ready = await self._await_ready(node)
            if ready is None:
                return
            if not ready:
                logger.info("Node %s failed upstream; skipping scoring", node.get_id())
                return

            # Input snapshot
            await self.event_broker.emit(
                ScoringInputSnapshotEvent(
                    correlation_id=str(node.get_id()),
                    node_id=str(node.get_id()),
                    ready_state=True,
                )
            )

            links = node.get_links()

            if not links:
                await self.event_broker.emit(
                    NoLinksToScoreEvent(
                        correlation_id=str(node.get_id()),
                        node=node,
                    )
                )
            else:
                await self.event_broker.emit(
                    ScoringStartedEvent(
                        correlation_id=str(node.get_id()),
                        worker_id=worker_id,
                        node_id=str(node.get_id()),
                    )
                )

                # NLP scoring always runs first, on every link.
                await self.nlp_service.score_links(
                    links=links,
                    parent=node,
                )

                sampled, llm_skip, drop = self.bucket_links(links)
                sampled, llm_skip = self._take_llm_calls(sampled, llm_skip)
                logger.debug(
                    "Node %s: %d sampled, %d high-confidence, %d dropped",
                    node.get_id(),
                    len(sampled),
                    len(llm_skip),
                    len(drop),
                )

                await self._emit_decided(HighScoreLinksEvent, node, llm_skip)
                await self._emit_decided(LowScoreLinksEvent, node, drop)

                # Core scoring call (LLM, sampled links only).
                # An empty sample is a bucketing outcome, not a failure; only
                # a call that returned nothing usable is reported as empty.
                scored_links, unanswered = await self._ask_llm(node, sampled)
                if unanswered:
                    await self._emit_decided(HighScoreLinksEvent, node, unanswered)
                if sampled and not scored_links and not unanswered:
                    await self.event_broker.emit(
                        EmptyScoreResultsEvent(
                            correlation_id=str(node.get_id()),
                            node=node,
                        )
                    )

                if scored_links:
                    # Forward any LLM-generated expansions into the
                    # semantic space's update pipeline (see
                    # NLPService.update_space / nlp/space_updater.py).
                    await self.nlp_service.update_space(scored_links)

                await self.event_broker.emit(
                    ScoringCompletedEvent(
                        correlation_id=str(node.get_id()),
                        node=node,
                        scored_links=scored_links,
                        output_count=len(scored_links),
                    )
                )

                await self.event_broker.emit(
                    LinksScoredEvent(
                        correlation_id=str(node.get_id()),
                        node=node,
                        scored_links=scored_links,
                    )
                )

        except Exception as e:
            # The log keeps the message so the cause is not lost, with secrets masked; the
            # event (sent to the UI) keeps only the class and status. No exc_info: a
            # traceback prints the request URL and headers.
            logger.warning(
                "Scoring failed for node %s: %s: %s",
                node.get_id(),
                type(e).__name__,
                redact_bounded_text(str(e)),
            )
            await self.event_broker.emit(
                ScoringFailedEvent(
                    correlation_id=str(node.get_id()),
                    node=node,
                    stage="SCORING_SERVICE",
                    error_type=type(e).__name__,
                    error_message=safe_error_message(e),
                )
            )

    async def _emit_decided(
        self,
        event_type: type[HighScoreLinksEvent | LowScoreLinksEvent],
        node: Node,
        links: list[Link],
    ) -> None:
        """Say which of the page's links were followed or dropped without asking the LLM."""
        node_id = str(node.get_id())
        await self.event_broker.emit(
            event_type(
                correlation_id=node_id,
                node=node,
                links=links,
                records=link_records(links),
                node_id=node_id,
            )
        )

    async def _ask_llm(self, node: Node, links: list[Link]) -> tuple[list[Link], list[Link]]:
        """The links the LLM scored, and those of a replayed run that has no answer about them.
        The second kind keeps its NLP score, like the links the call budget cannot pay for."""
        scored: list[Link] = []
        unanswered: list[Link] = []
        size = self.llm_batch_size or len(links) or 1
        for start in range(0, len(links), size):
            batch = links[start : start + size]
            try:
                scored += await self.scoring_service.score_links(node, batch)
            except AnswerNotRecordedError:
                unanswered += batch
        return scored, unanswered

    def _take_llm_calls(
        self, sampled: list[Link], llm_skip: list[Link]
    ) -> tuple[list[Link], list[Link]]:
        """Keep only the LLM-bound links the call budget can pay for; the rest are
        scored on NLP alone, best-ranked first, like the per-node cap does."""
        if self.call_budget is None or not sampled:
            return sampled, llm_skip
        size = self.llm_batch_size or len(sampled)
        needed = -(-len(sampled) // size)
        granted = self.call_budget.take(needed)
        keep = min(len(sampled), granted * size)
        if keep == len(sampled):
            return sampled, llm_skip
        sampled = sorted(sampled, key=ranking_score, reverse=True)
        return sampled[:keep], llm_skip + sampled[keep:]

    def bucket_links(self, links: list[Link]) -> tuple[list[Link], list[Link], list[Link]]:
        """Split scored links into low/mid/high NLP-confidence buckets,
        then decide which ones actually need an LLM call.

        - "low" links are mostly dropped, keeping a small random sample
          for exploration (report section 0.15.2's bias-correction idea).
          With percentile bucketing, a page with fewer links than
          ``percentile_min_links`` has none.
        - "mid" links always go to the LLM (the NLP signal is ambiguous).
        - "high" links are confident enough to mostly skip the LLM; only
          a budgeted mix of top-ranked + random ones are re-checked.

        Returns:
            (sampled, skip_llm, dropped): links bound for the LLM, links
            trusted without an LLM call, and links dropped outright.
        """
        low_cut_off, high_cut_off = self.low_threshold, self.high_threshold
        if self.percentile_bucketing:
            if len(links) >= self.percentile_min_links:
                low_cut_off, high_cut_off = percentile_cut_offs(
                    links, self.low_percentile, self.high_percentile
                )
            else:
                # Every link of an off-topic page can be below a fixed cut-off, and dropping
                # them all ends the crawl there. Asking about so few links is one small call.
                low_cut_off = -math.inf
        low, mid, high = split_by_score(links, low_cut_off, high_cut_off)

        low_budget = rounded_budget(len(low), self.low_score_sample_fraction, self.budget_rng)
        high_budget = rounded_budget(len(high), self.high_score_llm_fraction, self.budget_rng)
        high_random_budget = rounded_budget(
            high_budget, self.high_score_random_fraction, self.budget_rng
        )
        high_top_budget = high_budget - high_random_budget

        low_sample, dropped = draw_at_random(low, low_budget, self.rng)
        high_sample, high_rest = draw_at_random(high, high_random_budget, self.rng)
        high_rest.sort(key=ranking_score, reverse=True)
        sampled = low_sample + mid + high_sample + high_rest[:high_top_budget]
        skip_llm = high_rest[high_top_budget:]

        # Bound the LLM prompt: keep the best-ranked links, the rest are
        # trusted on their NLP score alone (like the high-confidence skips).
        if self.max_llm_links is not None and len(sampled) > self.max_llm_links:
            sampled.sort(key=ranking_score, reverse=True)
            skip_llm = skip_llm + sampled[self.max_llm_links :]
            sampled = sampled[: self.max_llm_links]

        return sampled, skip_llm, dropped
