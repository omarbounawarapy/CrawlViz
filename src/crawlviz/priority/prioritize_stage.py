import asyncio
from typing import Any

from crawlviz.events import (
    BasePipeline,
    HighScoreLinksEvent,
    LinksScoredEvent,
    PriorityCalculatedEvent,
    PriorityCalculationFailedEvent,
    PriorityCalculationStartedEvent,
    PriorityInputSnapshotEvent,
)
from crawlviz.priority.settings import PriorityConfig
from crawlviz.priority.strategy import StrategyFn, get_strategy
from crawlviz.shared import EventEmitter, Link, Node, describe_error


class PrioritizeStage(BasePipeline):
    """Computes a priority float for every scored link.

    Architecture rules enforced here:
        - Strategy is injected at init -- no runtime branching.
        - Strategy is a pure function: (node, link, nlp_bias, llm_bias) -> float.
        - No LLM calls, no embedding computation.
        - Input: LinksScoredEvent (links already have nlp_vector + score).
        - Output: PriorityCalculatedEvent (links have priority added).
    """

    def __init__(
        self,
        event_broker: EventEmitter,
        settings: PriorityConfig,
        *,
        strategy_name: str,
        max_concurrency: int,
        max_queue_size: int = 0,
    ):
        super().__init__(max_concurrency=max_concurrency)
        self.event_broker = event_broker
        self.nlp_bias = settings.nlp_bias
        self.llm_bias = settings.llm_bias
        # Normalized so an LLM-scored link and a trusted (NLP-only) link are
        # ranked on the same 0-1 scale. See docs/06-algorithms.md "Priority Scale".
        total = self.nlp_bias + self.llm_bias
        if total <= 0:
            raise ValueError("nlp_bias + llm_bias must be positive")
        self._nlp_weight = self.nlp_bias / total
        self._llm_weight = self.llm_bias / total
        # Strategy resolution fails fast at init, not at crawl time.
        self.strategy_name = strategy_name
        # A strategy registered at runtime has no weights in the settings.
        weights: dict[str, float] | None = getattr(settings, f"{strategy_name}_weights", None)
        self.strategy: StrategyFn = get_strategy(strategy_name, weights)

        self.queue = asyncio.Queue(maxsize=max_queue_size)

        self.handlers = {
            LinksScoredEvent: self._on_links_scored,
            HighScoreLinksEvent: self._on_links_scored,
        }

    # =========================================================
    # ENTRY POINT (CALLED BY EVENTBROKER)
    # =========================================================

    async def put(self, event: LinksScoredEvent) -> None:
        await self.handlers[type(event)](event)

    # =========================================================
    # HANDLER -- INGESTION + OBSERVABILITY TRACE
    # =========================================================

    async def _on_links_scored(self, event: LinksScoredEvent) -> None:
        links = getattr(event, "scored_links", None)
        if links is None:
            links = getattr(event, "links", None)
        if not links:
            return
        await self.event_broker.emit(
            PriorityInputSnapshotEvent(
                correlation_id=str(event.node.get_id()),
                node_id=str(event.node.get_id()),
                scored_links_count=len(links),
            )
        )
        await self.queue.put((event.node, links))

    # =========================================================
    # PROCESS ONE QUEUED (node, links) PAIR
    # =========================================================

    async def _process(self, item: Any, worker_id: int) -> None:
        node, links = item

        try:
            await self.event_broker.emit(
                PriorityCalculationStartedEvent(
                    correlation_id=str(node.get_id()),
                    worker_id=worker_id,
                    node_id=str(node.get_id()),
                    input_links_count=len(links),
                )
            )

            calculated = self.compute_priorities(node, links)

            await self.event_broker.emit(
                PriorityCalculatedEvent(
                    correlation_id=str(node.get_id()),
                    parent=node,
                    links=calculated,
                    output_count=len(calculated),
                    records=[
                        {
                            "url": c["link"].url,
                            "score": c["score"],
                            "nlp_score": getattr(c["link"], "_nlp_score", 0.0),
                            "priority": c["priority"],
                        }
                        for c in calculated
                    ],
                    parent_id=str(node.get_id()),
                )
            )

        except Exception as e:
            await self.event_broker.emit(
                PriorityCalculationFailedEvent(
                    correlation_id=str(node.get_id()),
                    node=node,
                    stage="PRIORITY_COMPUTATION",
                    error_type=type(e).__name__,
                    error_message=describe_error(e),
                    input_links_count=len(links),
                )
            )

    # =========================================================
    # PRIORITY COMPUTATION -- PURE, NO SIDE EFFECTS
    # =========================================================

    def compute_priorities(self, node: Node, links: list[Link]) -> list[dict[str, Any]]:
        """Apply `self.strategy` to every link.

        Returns:
            A list of ``{"link": Link, "score": int, "priority": float}`` dicts.
        """
        results = []
        for link in links:
            # An LLM score of 0 is a verdict, not a missing score.
            if getattr(link, "score", None) is not None:
                priority = self.strategy(node, link, self._nlp_weight, self._llm_weight)
            else:
                priority = self.strategy(node, link, 1, 0)

            results.append(
                {
                    "link": link,
                    "score": getattr(link, "score", 0) or 0,
                    "priority": priority,
                }
            )
        return results
