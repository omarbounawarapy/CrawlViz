"""A replayed run may hold no answer about some links: they keep their NLP score, and the page
is not scored again, which would fetch it again."""

import asyncio
from typing import Any, cast

from crawlviz.events import (
    EmptyScoreResultsEvent,
    HighScoreLinksEvent,
    LinksScoredEvent,
    ScoringFailedEvent,
)
from crawlviz.llm import AnswerNotRecordedError
from crawlviz.scoring import ScoreStage
from crawlviz.shared import Link, Node
from tests.stage_settings import FIXED_CUTS


class _Broker:
    def __init__(self) -> None:
        self.events: list[Any] = []  # Any: events of every type

    async def emit(self, event: Any) -> None:
        self.events.append(event)


class _Node:
    def __init__(self, links: list[Link]) -> None:
        self.links = links
        self.ready: asyncio.Future[bool] = asyncio.get_running_loop().create_future()
        self.ready.set_result(True)

    def get_id(self) -> int:
        return 7

    def get_links(self) -> list[Link]:
        return self.links


class _Nlp:
    async def score_links(self, links: list[Link], parent: object) -> None:
        for link in links:
            link.score = 1

    async def update_space(self, links: list[Link]) -> None:
        pass


class _ReplayedScoring:
    """Has an answer about the first batch only."""

    def __init__(self) -> None:
        self.asked = 0

    async def score_links(self, node: object, links: list[Link]) -> list[Link]:
        self.asked += 1
        if self.asked > 1:
            raise AnswerNotRecordedError
        return links


async def test_links_without_an_answer_are_followed_on_their_nlp_score() -> None:
    broker = _Broker()
    links = [Link(f"https://x.org/{number}", "", "") for number in range(4)]
    services: dict[str, Any] = {"scoring_service": _ReplayedScoring(), "nlp_service": _Nlp()}
    stage = ScoreStage(
        **services,
        event_broker=broker,
        low_threshold=0,
        high_threshold=2,
        high_score_llm_fraction=1.0,
        low_score_sample_fraction=0.0,
        high_score_random_fraction=0.0,
        **{**FIXED_CUTS, "llm_batch_size": 2},
    )

    await stage._process(cast(Node, _Node(links)), worker_id=0)

    def urls(event_type: type, name: str) -> list[str]:
        found = [event for event in broker.events if isinstance(event, event_type)]
        return [link.url for event in found for link in getattr(event, name)]

    assert urls(LinksScoredEvent, "scored_links") == [link.url for link in links[:2]]
    assert urls(HighScoreLinksEvent, "links") == [link.url for link in links[2:]]
    assert not [e for e in broker.events if isinstance(e, ScoringFailedEvent)]
    assert not [e for e in broker.events if isinstance(e, EmptyScoreResultsEvent)]
