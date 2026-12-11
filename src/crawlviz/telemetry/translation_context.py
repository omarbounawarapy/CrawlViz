"""What a translator function may use of the bridge that calls it."""

from typing import Any, Protocol

from crawlviz.telemetry.crawl_state_snapshot import CrawlStateSnapshot

# One UI message as it goes on the wire (Any: a JSON boundary).
Message = dict[str, Any]


class TranslationContext(Protocol):
    """The bridge's shared state and helpers, as the translator functions see them."""

    snapshot: CrawlStateSnapshot
    priority_strategy_name: str
    # url -> partial NODE_SCORED_DETAIL fields, waiting for the node to appear.
    pending_detail: dict[str, dict[str, Any]]

    # Mirrors TelemetryBridge.tick: every argument is keyword-only and names a message field.
    def tick(  # noqa: PLR0913
        self,
        *,
        stage: str,
        phase: str,
        node_id: str | None = None,
        worker_id: int | None = None,
        queue_size: int | None = None,
        detail: str | None = None,
    ) -> Message: ...

    def record_error(
        self, *, node_id: str | None, stage: str, error_type: str, error_message: str
    ) -> Message: ...
