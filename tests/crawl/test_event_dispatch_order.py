"""The order consumers hear an event in, and why that order cannot change what they do."""

import asyncio
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from crawlviz.config import RuntimePaths
from crawlviz.crawl import Crawler
from crawlviz.crawl.event_broker import EventBroker
from crawlviz.events import RequestFailedEvent, StopCrawlEvent
from crawlviz.nlp import BufferManager, SpaceUpdater
from tests.crawl.test_event_wiring import FAKE_BLUEPRINT, Fake

BROKER_TIMEOUT_SECONDS = 5.0


@dataclass
class PageSeen:
    number: int


class RecordingConsumer:
    """Notes each event it hears and when it is told to stop."""

    def __init__(self, name: str, log: list[tuple[str, object]]) -> None:
        self.name = name
        self.log = log

    @property
    def event_types(self) -> tuple[type, ...]:
        return (PageSeen, StopCrawlEvent)

    async def put(self, event: object) -> None:
        self.log.append((self.name, event))

    def stop(self) -> None:
        self.log.append((self.name, "stop"))


def _stop_event() -> StopCrawlEvent:
    return StopCrawlEvent(reason="MANUAL_STOP", node_count=0, max_depth=0, duration=0.0)


async def test_consumers_hear_each_event_in_subscription_order_then_stop_in_it() -> None:
    log: list[tuple[str, object]] = []
    broker = EventBroker()
    names = ("first", "second", "third")
    for name in names:
        consumer = RecordingConsumer(name, log)
        broker.subscribe(consumer, consumer.event_types)
    events = (PageSeen(1), PageSeen(2), _stop_event())
    for event in events:
        await broker.emit(event)

    await asyncio.wait_for(broker.start(), BROKER_TIMEOUT_SECONDS)

    assert log == [(name, item) for item in (*events, "stop") for name in names]


@pytest.mark.parametrize("consumer_key", ["debug", "retry"])
async def test_a_stage_only_queues_a_failed_request_when_it_hears_of_it(
    tmp_path: Path, consumer_key: str
) -> None:
    """So it does not matter which of the stages hears of the failure first."""
    crawler = Crawler("wikiMD.json", paths=RuntimePaths.under(tmp_path))
    crawler._load_blueprint_config(FAKE_BLUEPRINT)
    inert: Any = Fake()  # stands in for services that building a stage only stores
    stage = crawler._build_pipelines(FAKE_BLUEPRINT, inert, inert, inert)[consumer_key]
    event = RequestFailedEvent("fetch-1", None, "TimeoutError", "no answer")

    await stage.put(event)

    assert stage.queue.qsize() == 1
    assert stage.queue.get_nowait() is event
    assert crawler.event_broker.is_idle


async def test_the_space_updater_only_sets_its_flag_when_the_crawl_stops() -> None:
    """So the stages may hear of the stop before or after it: nothing is flushed here."""
    buffer = BufferManager()
    updater = SpaceUpdater(Fake(), buffer)
    await buffer.add("page", np.ones(1))

    await updater.put(_stop_event())

    assert updater._stop_event.is_set()
    assert await buffer.size() == 1
