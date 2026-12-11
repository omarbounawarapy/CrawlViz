"""PIPELINE_EVENT ticks for the scoring stage, and CANDIDATE_EVALUATED messages for
the links the cascade trusted without an LLM call or dropped.
"""

import time
from collections.abc import Callable
from typing import Any
from urllib.parse import unquote

from crawlviz.events import (
    HighScoreLinksEvent,
    LowScoreLinksEvent,
    ScoringCompletedEvent,
    ScoringEnqueuedEvent,
    ScoringFailedEvent,
    ScoringStartedEvent,
)
from crawlviz.telemetry.translation_context import Message, TranslationContext


def on_scoring_enqueued(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="scoring", phase="enqueued", node_id=event.node_id, queue_size=event.queue_size
    )


def on_scoring_started(bridge: TranslationContext, event: Any) -> Message:
    return bridge.tick(
        stage="scoring", phase="started", node_id=event.node_id, worker_id=event.worker_id
    )


def on_scoring_completed(bridge: TranslationContext, event: Any) -> Message:
    node_id = str(event.node.get_id())
    return bridge.tick(
        stage="scoring",
        phase="completed",
        node_id=node_id,
        detail=f"{event.output_count} sent to LLM",
    )


def on_scoring_failed(bridge: TranslationContext, event: Any) -> list[Message]:
    node_id = str(event.node.get_id())
    return [
        bridge.tick(stage="scoring", phase="failed", node_id=node_id, detail=event.error_message),
        bridge.record_error(
            node_id=node_id,
            stage="scoring",
            error_type=event.error_type,
            error_message=event.error_message,
        ),
    ]


def _candidate_message(bridge: TranslationContext, event: Any, decision: str) -> Message | None:
    """Shared by on_high_score_links / on_low_score_links -- these are
    the two cascade buckets that (respectively) skip the LLM because
    the NLP signal is already confident, or get dropped outright. This
    is the direct fix for the "what didn't happen" blind spot:
    without this, links the cascade
    rejects or fast-tracks leave no trace anywhere in the UI.
    """
    if not event.links:
        return None

    parent_id = str(event.node.get_id())
    candidates: list[Message] = []
    for link in event.links:
        nlp_score = getattr(link, "_nlp_score", 0.0)
        breakdown = dict(getattr(link, "nlp_vector", {}) or {})
        bridge.snapshot.add_candidate(
            parent_id=parent_id,
            url=unquote(link.url),
            nlp_score=nlp_score,
            decision=decision,
            nlp_breakdown=breakdown,
        )
        candidates.append(
            {
                "url": unquote(link.url),
                "nlp_score": nlp_score,
                "nlp_breakdown": breakdown,
            }
        )

    return {
        "type": "CANDIDATE_EVALUATED",
        "ts": time.time(),
        "parent_id": parent_id,
        "decision": decision,
        "candidates": candidates,
    }


def on_high_score_links(bridge: TranslationContext, event: Any) -> Message | None:
    return _candidate_message(bridge, event, "trusted_no_llm")


def on_low_score_links(bridge: TranslationContext, event: Any) -> Message | None:
    return _candidate_message(bridge, event, "dropped")


SCORING_TRANSLATORS: dict[type, Callable[[TranslationContext, Any], Any]] = {
    ScoringEnqueuedEvent: on_scoring_enqueued,
    ScoringStartedEvent: on_scoring_started,
    ScoringCompletedEvent: on_scoring_completed,
    ScoringFailedEvent: on_scoring_failed,
    HighScoreLinksEvent: on_high_score_links,
    LowScoreLinksEvent: on_low_score_links,
}
