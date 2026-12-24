"""UI messages for a node's lifecycle: added, fetched, filtered, scored, expanded, stopped."""

import time
from collections.abc import Callable
from typing import Any
from urllib.parse import unquote

from crawlviz.events import (
    ContentFilteredEvent,
    LinksScoredEvent,
    NodeAddedEvent,
    PageFetchedEvent,
    PriorityCalculatedEvent,
    StopCrawlEvent,
    StorageNodeUpdatedEvent,
)
from crawlviz.telemetry.translation_context import Message, TranslationContext

# Defensive cap on the url -> pending-detail correlation cache (see
# on_priority_calculated / on_node_added below). Only relevant if a link
# that was priority-scored somehow never becomes a node (e.g. the crawl's
# stop condition fires in the gap between the two events) -- normal
# operation drains this via pop() well before it matters.
MAX_PENDING_DETAIL = 2000


def on_node_added(bridge: TranslationContext, event: Any) -> list[Message]:
    node = event.node
    node_id = str(node.get_id())
    url = unquote(node.link.url)
    parent_id = str(node.parent.get_id()) if node.parent and node.parent != "" else None
    record = bridge.snapshot.add_node(
        node_id=node_id,
        url=url,
        depth=node.get_depth(),
        priority=node.get_priority(),
        llm_score=node.get_llm_score(),
        parent_id=parent_id,
    )
    bridge.snapshot.increment("nodes_created")

    messages: list[Message] = [
        {
            "type": "NODE_ADDED",
            "ts": time.time(),
            "node": record.to_dict(),
        }
    ]

    # If this node's link went through the scoring cascade (it almost
    # always will -- the only nodes that don't are seeds), the pending
    # cache populated in on_priority_calculated has its NLP breakdown
    # and LLM score waiting under this same URL. Consume it now that a
    # real node_id exists to key it by.
    pending = bridge.pending_detail.pop(url, None)
    if pending is not None:
        detail = bridge.snapshot.set_node_detail(
            node_id=node_id,
            nlp_score=pending.get("nlp_score"),
            nlp_breakdown=pending.get("nlp_breakdown"),
            llm_score=pending.get("llm_score"),
            priority=pending.get("priority"),
            priority_strategy=bridge.priority_strategy_name,
        )
        messages.append(
            {
                "type": "NODE_SCORED_DETAIL",
                "ts": time.time(),
                **detail.to_dict(),
            }
        )

    return messages


def on_page_fetched(bridge: TranslationContext, event: Any) -> Message:
    node_id = str(event.node.get_id())
    bridge.snapshot.set_node_state(node_id, "FETCHED")
    bridge.snapshot.increment("nodes_fetched")

    return {
        "type": "NODE_STATE_CHANGED",
        "ts": time.time(),
        "node_id": node_id,
        "state": "FETCHED",
    }


def on_content_filtered(bridge: TranslationContext, event: Any) -> list[Message]:
    node_id = str(event.node.get_id())
    bridge.snapshot.set_node_state(node_id, "FILTERED")
    bridge.snapshot.increment("nodes_filtered")
    bridge.snapshot.increment("total_links_found", by=event.accepted_links_count)

    return [
        {
            "type": "NODE_STATE_CHANGED",
            "ts": time.time(),
            "node_id": node_id,
            "state": "FILTERED",
            "links_accepted": event.accepted_links_count,
            "links_rejected": event.rejected_links_count,
            "items_accepted": event.accepted_items_count,
        },
        # Closes the stage's started tick, which gives it a duration.
        bridge.tick(
            stage="filtering",
            phase="completed",
            node_id=node_id,
            detail=f"{event.accepted_links_count} links accepted",
        ),
    ]


def on_links_scored(bridge: TranslationContext, event: Any) -> Message:
    node_id = str(event.node.get_id())
    bridge.snapshot.set_node_state(node_id, "SCORED")
    bridge.snapshot.count_page("nodes_scored", node_id)

    return {
        "type": "NODE_STATE_CHANGED",
        "ts": time.time(),
        "node_id": node_id,
        "state": "SCORED",
        "scored_count": len(event.scored_links),
    }


def on_priority_calculated(bridge: TranslationContext, event: Any) -> list[Message]:
    parent_id = str(event.parent.get_id())
    bridge.snapshot.set_node_state(parent_id, "EXPANDED")
    bridge.snapshot.count_page("nodes_expanded", parent_id)

    # Stash each child's cascade breakdown under its (not-yet-a-node)
    # URL so on_node_added can attach it once the node itself exists.
    # This is the only point in the pipeline where a Link object still
    # carries both its NLP vector *and* its LLM score (if any) together
    # -- one hop later, StorageSink mints a fresh Node and the Link
    # is no longer directly reachable from any subsequent event.
    for entry in event.links:
        link = entry["link"]
        url = unquote(link.url)
        if len(bridge.pending_detail) >= MAX_PENDING_DETAIL:
            bridge.pending_detail.pop(next(iter(bridge.pending_detail)))
        bridge.pending_detail[url] = {
            "nlp_score": getattr(link, "_nlp_score", None),
            "nlp_breakdown": dict(getattr(link, "nlp_vector", {}) or {}),
            # The link's own score is None when no LLM call was made; a
            # score of 0 is a real verdict and must reach the UI as 0.
            "llm_score": getattr(link, "score", None),
            "priority": entry.get("priority"),
        }

    return [
        {
            "type": "NODE_EXPANDED",
            "ts": time.time(),
            "parent_id": parent_id,
            "children_count": len(event.links),
            "children": [
                {
                    "url": unquote(link["link"].url),
                    "score": link["score"],
                    "priority": link["priority"],
                }
                for link in event.links
            ],
        },
        bridge.tick(
            stage="priority",
            phase="completed",
            node_id=parent_id,
            detail=f"{len(event.links)} links prioritised",
        ),
    ]


def on_node_updated(bridge: TranslationContext, event: Any) -> Message | None:
    # Items are now persisted; update metric only. Not broadcast — too
    # granular as its own message (unchanged judgment call from V1) --
    # but every item that lands here already showed up as a
    # PIPELINE_EVENT completed tick for the transformation stage.
    bridge.snapshot.increment("total_items_stored", by=len(event.items))
    return None


def on_crawl_stopped(bridge: TranslationContext, event: Any) -> Message:
    bridge.snapshot.mark_stopped(event.reason)

    return {
        "type": "CRAWL_STOPPED",
        "ts": time.time(),
        "reason": event.reason,
        "node_count": event.node_count,
        "max_depth": event.max_depth,
        "duration": event.duration,
        "detail": event.detail,
        "metrics": bridge.snapshot.metrics.to_dict(),
    }


NODE_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    NodeAddedEvent: on_node_added,
    PageFetchedEvent: on_page_fetched,
    ContentFilteredEvent: on_content_filtered,
    LinksScoredEvent: on_links_scored,
    PriorityCalculatedEvent: on_priority_calculated,
    StorageNodeUpdatedEvent: on_node_updated,
    StopCrawlEvent: on_crawl_stopped,
}
