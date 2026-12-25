"""A scoring failure event reaches the UI, so it must not carry the failed request's
URL, key or headers (SEC-3)."""

import asyncio
import logging
from typing import Any, cast

import aiohttp
import pytest
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from crawlviz.events import ScoringFailedEvent
from crawlviz.scoring import ScoreStage
from crawlviz.shared import Node
from crawlviz.shared.redaction import MAX_BOUNDED_TEXT_CHARS, TEXT_CUT_MARK
from tests.stage_settings import FIXED_CUTS

FAKE_KEY = "FAKEKEY-0123456789"


class _Broker:
    def __init__(self) -> None:
        self.events: list[Any] = []

    async def emit(self, event: Any) -> None:
        self.events.append(event)


class _Node:
    def __init__(self) -> None:
        self.ready: asyncio.Future[bool] = asyncio.get_running_loop().create_future()
        self.ready.set_result(True)

    def get_id(self) -> int:
        return 7

    def get_links(self) -> list[object]:
        return [object()]


class _FailingNlp:
    def __init__(self, error: Exception | None = None) -> None:
        self._error = error

    async def score_links(self, links: Any, parent: Any) -> None:
        if self._error is not None:
            raise self._error
        url = URL(f"https://user:hunter2@api.example/v1?key={FAKE_KEY}")
        headers = CIMultiDictProxy(CIMultiDict({"x-goog-api-key": FAKE_KEY}))
        info = aiohttp.RequestInfo(url, "POST", headers, url)
        raise aiohttp.ClientResponseError(info, (), status=429, message="Too Many Requests")


def _pipeline(broker: _Broker, nlp: _FailingNlp) -> ScoreStage:
    return ScoreStage(
        scoring_service=object(),  # type: ignore[arg-type]
        nlp_service=nlp,  # type: ignore[arg-type]
        event_broker=broker,
        low_threshold=0.2,
        high_threshold=0.8,
        high_score_llm_fraction=1.0,
        low_score_sample_fraction=0.0,
        high_score_random_fraction=0.0,
        **FIXED_CUTS,
    )


async def test_scoring_failure_event_carries_class_and_status_only() -> None:
    broker = _Broker()
    pipeline = _pipeline(broker, _FailingNlp())

    await pipeline._process(cast(Node, _Node()), worker_id=0)

    failed = [e for e in broker.events if isinstance(e, ScoringFailedEvent)]
    assert len(failed) == 1
    assert failed[0].error_type == "ClientResponseError"
    assert failed[0].error_message == "ClientResponseError (HTTP 429)"
    assert FAKE_KEY not in failed[0].error_message


async def test_scoring_failure_log_says_what_went_wrong_with_secrets_masked(
    caplog: pytest.LogCaptureFixture,
) -> None:
    broker = _Broker()
    error = ValueError(f"scores must be numbers, got a reply with api_key={FAKE_KEY}")
    pipeline = _pipeline(broker, _FailingNlp(error))

    with caplog.at_level(logging.WARNING, logger="pipelines.scoring_pipeline"):
        await pipeline._process(cast(Node, _Node()), worker_id=0)

    logged = "\n".join(record.getMessage() for record in caplog.records)
    assert "scores must be numbers" in logged
    assert FAKE_KEY not in logged
    failed = [e for e in broker.events if isinstance(e, ScoringFailedEvent)]
    assert failed[0].error_message == "ValueError"


async def test_scoring_failure_log_keeps_a_long_message_to_the_limit_and_marks_the_cut(
    caplog: pytest.LogCaptureFixture,
) -> None:
    broker = _Broker()
    error = ValueError(f"reply with api_key={FAKE_KEY} " + "x" * (MAX_BOUNDED_TEXT_CHARS * 10))
    pipeline = _pipeline(broker, _FailingNlp(error))

    with caplog.at_level(logging.WARNING, logger="pipelines.scoring_pipeline"):
        await pipeline._process(cast(Node, _Node()), worker_id=0)

    logged = caplog.records[-1].getMessage()
    assert FAKE_KEY not in logged
    assert logged.endswith(TEXT_CUT_MARK)
    assert len(logged) < MAX_BOUNDED_TEXT_CHARS * 2
