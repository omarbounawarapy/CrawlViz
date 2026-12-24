from collections import defaultdict
from collections.abc import Iterable
from typing import Any

from crawlviz.events import EventConsumer


class EventRegistry:
    """Maps event types to the pipelines subscribed to them.

    Used internally by EventBroker; pipelines register interest via
    EventBroker.subscribe() rather than touching this directly.
    """

    def __init__(self) -> None:
        self.registry: dict[type[Any], list[EventConsumer]] = defaultdict(list)

    def subscribe(self, pipeline: EventConsumer, event_types: Iterable[type[Any]]) -> None:
        """Register `pipeline` as a consumer of each event type in `event_types`."""
        for event_type in event_types:
            self.registry[event_type].append(pipeline)

    def event_consumers(self, event: Any) -> list[EventConsumer]:
        """Return every pipeline subscribed to `event`'s type."""
        return self.registry[type(event)]

    def all_consumers(self) -> list[EventConsumer]:
        """Return every unique pipeline subscribed to *any* event type,
        in first-subscribed order. Used by EventBroker to broadcast
        shutdown to every pipeline once the crawl ends, regardless of
        whether that particular pipeline is individually subscribed to
        StopCrawlEvent -- see EventBroker._shutdown().
        """
        seen: set[int] = set()
        consumers: list[EventConsumer] = []
        for subscribers in self.registry.values():
            for consumer in subscribers:
                if id(consumer) not in seen:
                    seen.add(id(consumer))
                    consumers.append(consumer)
        return consumers
