"""The texts of a page's links are embedded together, and the scores do not depend on it."""

import asyncio
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from crawlviz.nlp import EmbeddingConfig, NlpConfig, NLPService
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.shared import Link

PARENT = SimpleNamespace(content="Insulin lowers glucose.", id=1)


class CountingEngine(HashingEmbeddingEngine):
    """Remembers each call and refuses a batch that holds the text ``broken``."""

    def __init__(self) -> None:
        super().__init__()
        self.calls: list[str | list[str]] = []

    def encode(self, texts: str | list[str]) -> np.ndarray:
        self.calls.append(texts)
        if "broken" in texts:
            raise ValueError("this text cannot be embedded")
        return super().encode(texts)


class Descriptions:
    async def send(self, context: object) -> dict[str, object]:
        return {"descriptions": ["insulin and glucose"]}


async def _service(tmp_path: Path, engine: CountingEngine) -> NLPService:
    service = NLPService(
        "bp",
        "insulin",
        Descriptions(),
        {"llm_type": "groq", "llm_model": "m", "style": "rich", "num_descriptions": 1},
        engine=engine,
        embeddings=EmbeddingConfig(),
        settings=NlpConfig(),
        store_base_dir=str(tmp_path),
    )
    await service.start()
    # The first page also embeds what every page needs, such as the boilerplate examples.
    await service.score_links([], PARENT)
    engine.calls.clear()
    return service


def _links(count: int) -> list[Link]:
    return [Link(f"https://a.test/{n}", f"insulin {n}", "about glucose") for n in range(count)]


def test_a_page_of_links_takes_one_call_and_repeated_texts_are_embedded_once(
    tmp_path: Path,
) -> None:
    async def run() -> tuple[CountingEngine, list[Link]]:
        engine = CountingEngine()
        service = await _service(tmp_path, engine)
        return engine, await service.score_links(_links(40), PARENT)

    engine, links = asyncio.run(run())
    texts, _page = engine.calls  # all its links, then the page's own text
    assert isinstance(texts, list)
    assert len(texts) == len(set(texts)) == 40 + 40 + 1  # anchors, link texts, one context
    assert all(link.nlp_vector for link in links)


def test_links_score_the_same_alone_and_together(tmp_path: Path) -> None:
    async def run() -> tuple[list[Link], list[Link]]:
        service = await _service(tmp_path, CountingEngine())
        together = await service.score_links(_links(5), PARENT)
        alone = _links(5)
        for link in alone:
            await service.score_links([link], PARENT)
        return together, alone

    together, alone = asyncio.run(run())
    assert [link.nlp_vector for link in together] == [link.nlp_vector for link in alone]


def test_a_text_that_cannot_be_embedded_costs_only_its_own_link(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    async def run() -> list[Link]:
        service = await _service(tmp_path, CountingEngine())
        links = _links(3)
        links[1].anchor = "broken"
        return await service.score_links(links, PARENT)

    good, broken, also_good = asyncio.run(run())
    assert good._nlp_score > 0 and also_good._nlp_score > 0
    assert broken._nlp_score == 0.0 and broken.nlp_vector == {}
    assert "Failed to vectorize link: https://a.test/1" in caplog.text
