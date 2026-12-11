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
from crawlviz.priority.strategy import StrategyFn, get_strategy
from crawlviz.shared import Node, describe_error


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
        storage,
        event_broker,
        nlp_bias: float = 60,
        llm_bias: float = 40,
        strategy_name: str = "balanced",
        max_queue_size: int = 0,
        max_concurrency: int = 10,
        strategy_weights: dict | None = None,
    ):
        super().__init__(max_concurrency=max_concurrency)
        self.event_broker = event_broker
        self.storage = storage
        self.nlp_bias = nlp_bias
        self.llm_bias = llm_bias
        # Normalized so an LLM-scored link and a trusted (NLP-only) link are
        # ranked on the same 0-1 scale. See docs/06-algorithms.md "Priority Scale".
        total = nlp_bias + llm_bias
        if total <= 0:
            raise ValueError("nlp_bias + llm_bias must be positive")
        self._nlp_weight = nlp_bias / total
        self._llm_weight = llm_bias / total
        # Strategy resolution fails fast at init, not at crawl time.
        self.strategy_name = strategy_name
        self.strategy: StrategyFn = get_strategy(strategy_name, strategy_weights)

        self.queue: asyncio.Queue = asyncio.Queue(maxsize=max_queue_size)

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

    async def _process(self, item, worker_id: int) -> None:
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

            calculated = self._compute_priorities(node, links)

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

    def _compute_priorities(self, node: Node, links: list) -> list[dict[str, Any]]:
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
