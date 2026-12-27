"""What the LLM writes about links may widen the topic, but not replace it."""

import asyncio
from pathlib import Path

import pytest

from crawlviz.nlp import EmbeddingConfig, NlpConfig, NLPService
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.nlp.nlp_service import MAX_EXPANSIONS_PER_PAGE
from crawlviz.shared import Domain, Link, Node

FOOTBALL = "football match results and league table"


class SeedLlm:
    async def send(self, context: object) -> dict[str, list[str]]:
        return {"descriptions": ["insulin and blood glucose", "diabetes treatment"]}


async def service(folder: Path) -> NLPService:
    nlp = NLPService(
        blueprint_id="bp",
        target_topic="diabetes and insulin",
        llm_handler=SeedLlm(),
        expansion_config={"llm_type": "x", "llm_model": "m", "num_descriptions": 2},
        embeddings=EmbeddingConfig(),
        settings=NlpConfig(),
        store_base_dir=str(folder),
        engine=HashingEmbeddingEngine(),
    )
    await nlp.start()
    return nlp


def judged(url: str, relevance: str | None, score: int | None, expansions: list[str]) -> Link:
    link = Link(url=url, anchor="", context="")
    link.relevance_type, link.score, link.expansions = relevance, score, expansions
    return link


@pytest.mark.parametrize("relevance", ["irrelevant", "ambiguous", None])
def test_a_link_judged_off_topic_does_not_widen_the_topic(
    tmp_path: Path, relevance: str | None
) -> None:
    async def similarity_of_a_football_link_before_and_after() -> list[float]:
        nlp = await service(tmp_path)
        page = Node(0, url="https://s.test", domain=Domain("s", "https://s.test", "//a"))
        seen = []
        for _ in range(2):
            link = Link(url="https://s.test/f", anchor=FOOTBALL, context="")
            await nlp.score_links(links=[link], parent=page)
            seen.append(link.nlp_vector["target_similarity"])
            await nlp.update_space(
                [judged("https://s.test/g", relevance, 5, [FOOTBALL, f"{FOOTBALL} today"])]
            )
            nlp.flush_buffer()
        return seen

    before, after = asyncio.run(similarity_of_a_football_link_before_and_after())
    assert after == pytest.approx(before)


def test_one_page_adds_a_bounded_number_and_the_best_links_come_first(tmp_path: Path) -> None:
    async def added() -> list[str]:
        nlp = await service(tmp_path)
        links = [
            judged(
                f"https://s.test/{score}", "direct", score, [f"insulin {score} {i}" for i in "ab"]
            )
            for score in range(40)
        ]
        await nlp.update_space(links)
        assert nlp.space is not None
        before = {entry.key for entry in nlp.space.entries}
        nlp.flush_buffer()
        return [entry.key for entry in nlp.space.entries if entry.key not in before]

    keys = asyncio.run(added())
    assert len(keys) == MAX_EXPANSIONS_PER_PAGE
    assert keys[0].startswith("https://s.test/39::")
