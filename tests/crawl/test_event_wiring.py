"""Regression coverage for Crawler's event subscription wiring.

src/crawlviz/crawl/crawler.py's _wire_subscriptions used to be a flat, hand-maintained list
mapping event types to the pipelines that should receive them. That shape made
it easy for a pipeline to be built to handle an event (its handler table maps
it) without ever being subscribed to receive it -- which is exactly what
happened to HighScoreLinksEvent: PrioritizeStage has always known how to
process it, but nothing subscribed PrioritizeStage to receive it, so every
link the cascade was confident enough to trust without an LLM call was
silently dropped from the crawl instead of being fast-tracked into it. Each
consumer now names its events in ``event_types`` and is subscribed to exactly
those.

This suite builds a real Crawler, drives it through the same construction
path src/crawlviz/crawl/crawler.py.start() uses, and asserts directly against the live
EventBroker registry -- so a future edit that reintroduces this class of gap
(or a new one like it) fails a test instead of waiting for another audit.
"""

from pathlib import Path
from typing import Any

import pytest

from crawlviz.config import RuntimePaths
from crawlviz.crawl import Crawler
from crawlviz.events import (
    EventConsumer,
    FilteringPipelineErrorEvent,
    HighScoreLinksEvent,
    LowScoreLinksEvent,
    PageFetchedEvent,
    ProcessingExtractionFailedEvent,
    RequestFailedEvent,
    StopCrawlEvent,
)
from crawlviz.nlp import BufferManager, SpaceUpdater
from crawlviz.telemetry import CrawlStateSnapshot, TelemetryBridge

FAKE_BLUEPRINT = {
    "blueprint_id": "test-bp",
    "target_topic": "test topic",
    "extraction": {"fields": []},
    "expansion": {},
    "scoring": {
        "strategy": "TOPICAL",
        "params": {"scoring_type": "topical", "model_information": {}},
    },
    "stop_conditions": {
        "max_nodes": 50,
        "max_depth": 3,
        "max_duration": 60,
        "no_progress_timeout": 30,
        "stop_url": None,
        "priority_strategy": "balanced",
    },
}


class Fake:
    """Stand-in for nlp_service / scoring_service -- none of
    these get their methods called during pipeline construction or
    subscription wiring, only stored as attributes, so an inert object is
    sufficient for this test's purposes. Any: it takes the place of several types."""

    def __getattr__(self, name: str) -> Any:
        return Fake()

    def __call__(self, *a: object, **k: object) -> Any:
        return Fake()


def build_pipelines(crawler: Crawler) -> dict[str, Any]:
    """The crawler's stages by key, around services that do nothing.

    Any: each test reads the settings of the stage it is about."""
    service: Any = Fake()
    return dict(crawler._build_pipelines(FAKE_BLUEPRINT, service, service, service))


@pytest.fixture
def wired_crawler(tmp_path: Path) -> Crawler:
    crawler = Crawler("wikiMD.json", paths=RuntimePaths.under(tmp_path))
    crawler._load_blueprint_config(FAKE_BLUEPRINT)
    pipelines = build_pipelines(crawler)
    crawler._build_ui_layer()
    crawler._wire_subscriptions(pipelines, SpaceUpdater(Fake(), BufferManager()))
    return crawler


def consumers_of(crawler: Crawler, event_type: type) -> list[str]:
    registry = crawler.event_broker.registry.registry
    return [type(c).__name__ for c in registry.get(event_type, [])]


class TestCascadeSubscriptionGap:
    """Guards the fix for the HighScoreLinksEvent bug described above."""

    def test_priority_pipeline_receives_high_score_links(self, wired_crawler: Crawler) -> None:
        consumers = consumers_of(wired_crawler, HighScoreLinksEvent)
        assert "PrioritizeStage" in consumers, (
            "PrioritizeStage is not subscribed to HighScoreLinksEvent -- "
            "high-confidence links will be scored, bucketed, and then "
            "silently dropped instead of fast-tracked into the frontier."
        )

    def test_telemetry_bridge_receives_both_cascade_decision_events(
        self, wired_crawler: Crawler
    ) -> None:
        for event_type in (HighScoreLinksEvent, LowScoreLinksEvent):
            consumers = consumers_of(wired_crawler, event_type)
            assert "TelemetryBridge" in consumers, (
                f"TelemetryBridge is not subscribed to {event_type.__name__} -- "
                "the cascade's decision trail (which candidates were "
                "trusted/dropped) would not reach the UI."
            )


class TestFailureEventsAreNoLongerSilent:
    """Guards the fix for the two previously-orphaned failure events: before
    this, an extraction or filtering exception produced no log line and no
    UI signal anywhere."""

    @pytest.mark.parametrize(
        "event_type", [FilteringPipelineErrorEvent, ProcessingExtractionFailedEvent]
    )
    def test_failure_reaches_debug_log_and_ui(
        self, wired_crawler: Crawler, event_type: type
    ) -> None:
        consumers = consumers_of(wired_crawler, event_type)
        assert "DebugLogSink" in consumers
        assert "TelemetryBridge" in consumers


class TestTelemetryBridgeCoverage:
    def test_subscribed_to_substantially_more_than_the_v1_translator(
        self, wired_crawler: Crawler
    ) -> None:
        registry = wired_crawler.event_broker.registry.registry
        subscribed = [
            event_type
            for event_type, consumers in registry.items()
            if any(type(c).__name__ == "TelemetryBridge" for c in consumers)
        ]
        # V1's UIEventTranslator subscribed to 7 event types.
        assert len(subscribed) >= 30


def subscribed_to(crawler: Crawler, consumer: EventConsumer) -> set[type]:
    registry = crawler.event_broker.registry.registry
    return {event_type for event_type, consumers in registry.items() if consumer in consumers}


class TestConsumersNameTheirEvents:
    """Each consumer's ``event_types`` is the one list of what it receives."""

    def test_every_consumer_is_subscribed_to_exactly_its_event_types(
        self, wired_crawler: Crawler
    ) -> None:
        consumers = wired_crawler.event_broker.registry.all_consumers()
        assert len(consumers) == 15  # 13 stages, the space updater, the telemetry bridge
        for consumer in consumers:
            name = type(consumer).__name__
            assert isinstance(consumer, EventConsumer), name
            assert subscribed_to(wired_crawler, consumer) == set(consumer.event_types), name

    def test_consumers_hear_an_event_in_subscription_order(self, wired_crawler: Crawler) -> None:
        # The stage registry order, then the space updater, then the UI bridge.
        assert consumers_of(wired_crawler, StopCrawlEvent) == [
            "CrawlLogSink",
            "FetchStage",
            "ExportSink",
            "StopController",
            "SpaceUpdater",
            "TelemetryBridge",
        ]
        assert consumers_of(wired_crawler, RequestFailedEvent) == [
            "DebugLogSink",
            "RetryStage",
            "TelemetryBridge",
        ]
        assert consumers_of(wired_crawler, PageFetchedEvent) == [
            "CrawlLogSink",
            "CanonicalizeStage",
            "ExtractStage",
            "StorageSink",
            "StopController",
            "TelemetryBridge",
        ]

    def test_handler_tables_are_the_source(self) -> None:
        updater = SpaceUpdater(Fake(), BufferManager())
        assert updater.event_types == tuple(updater.handlers)
        bridge = TelemetryBridge(CrawlStateSnapshot(), Fake())
        with pytest.raises(RuntimeError):
            _ = bridge.event_types
        bridge.register_handlers()
        assert bridge.event_types == tuple(bridge._dispatch)


class TestRuntimeConfigIsTheSource:
    def test_overrides_reach_the_pipelines(self, tmp_path: Path) -> None:
        from crawlviz.config.runtime_config import RuntimeConfig

        cfg = RuntimeConfig.model_validate(
            {
                "scoring_cascade": {"low_threshold": 0.1, "high_threshold": 0.9},
                "export": {"batch_size": 7},
            }
        )
        crawler = Crawler("wikiMD.json", config=cfg, paths=RuntimePaths.under(tmp_path))
        crawler._load_blueprint_config(FAKE_BLUEPRINT)
        p = build_pipelines(crawler)
        assert (p["scoring"].low_threshold, p["scoring"].high_threshold) == (0.1, 0.9)


class TestFilesystemRootsAreInjectable:
    def test_construction_needs_no_keys_and_writes_only_under_tmp(self, tmp_path: Path) -> None:
        paths = RuntimePaths.under(tmp_path)
        assert not paths.keys_file.exists()
        crawler = Crawler("wikiMD.json", paths=paths)
        crawler._load_blueprint_config(FAKE_BLUEPRINT)
        build_pipelines(crawler)
        assert (tmp_path / "logs").is_dir()
        assert (tmp_path / "debug").is_dir()
        assert (tmp_path / "export").is_dir()


class TestSeededDeterminism:
    def test_same_seed_same_bucketing_and_jitter(self, tmp_path: Path) -> None:
        def build(seed: int) -> dict[str, Any]:
            c = Crawler(
                "wikiMD.json",
                paths=RuntimePaths.under(tmp_path),
                seed=seed,
                fetch_concurrency=1,
                scoring_concurrency=1,
            )
            c._load_blueprint_config(FAKE_BLUEPRINT)
            return build_pipelines(c)

        class L:
            def __init__(self, s: float) -> None:
                self._nlp_score = s

        def run(p: dict[str, Any]) -> tuple[list[float], list[float]]:
            links = [L(i / 100) for i in range(100)]
            sampled, skip, dropped = p["scoring"].bucket_links(links)
            return (
                [link._nlp_score for link in sampled],
                [p["requests"].rng.random() for _ in range(5)],
            )

        a, b, c = run(build(7)), run(build(7)), run(build(8))
        assert a == b
        assert a != c
        p = build(7)
        assert p["requests"].max_concurrency == 1 and p["scoring"].max_concurrency == 1
