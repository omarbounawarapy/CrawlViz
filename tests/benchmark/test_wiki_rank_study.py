"""The ranking study asks each method once and records one score per link."""

import asyncio
import json
from functools import partial
from pathlib import Path

import pytest

from crawlviz.benchmark import wiki_rank_study
from crawlviz.benchmark.wiki_questions import LinkOption, RankingQuestion
from crawlviz.benchmark.wiki_rank_study import UNANSWERED, run_study, summary
from crawlviz.llm import LlmContext
from crawlviz.nlp import NLPService
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine

ANCHORS = {"But": 0, "Pont": 1, "Mur": 3, "Oubli": 2}
QUESTION = RankingQuestion(
    topic="le but",
    page="Départ",
    page_url="https://frozen.test/wiki/D",
    page_text="Le pont mène au but.",
    steps=1,
    options=[LinkOption(f"https://frozen.test/wiki/{a}", a, a, s) for a, s in ANCHORS.items()],
)


class Model:
    """Scores by a fixed table and never answers for one link."""

    def __init__(self) -> None:
        self.prompts: list[str] = []

    async def send(self, context: LlmContext) -> dict[str, object]:
        prompt = context.get_prompt()
        self.prompts.append(prompt)
        if "CANDIDATES" not in prompt:
            return {"descriptions": ["le but", "arriver au but"]}
        scores = {"But": 90, "Pont": 60, "Mur": 5}
        return {
            "results": [
                {"url": name, "score": score, "relevance_type": "partial", "expansions": []}
                for name, score in scores.items()
            ]
        }


@pytest.fixture(autouse=True)
def _no_model_download(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        wiki_rank_study,
        "NLPService",
        partial(NLPService, engine=HashingEmbeddingEngine()),
    )


def test_every_method_scores_every_link_and_a_rerun_asks_nothing(tmp_path: Path) -> None:
    model = Model()
    asyncio.run(run_study([QUESTION], tmp_path, model, "hashing"))
    answer = json.loads((tmp_path / "answers.jsonl").read_text())
    assert answer["option_steps"] == [0, 1, 3, 2]
    assert answer["scores"]["llm_path"] == [90.0, 60.0, 5.0, UNANSWERED]
    assert {len(scores) for scores in answer["scores"].values()} == {4}
    topic_prompt, path_prompt = model.prompts[1:]
    assert "good step on the way" in path_prompt
    assert "good step on the way" not in topic_prompt

    asyncio.run(run_study([QUESTION], tmp_path, model, "hashing"))
    assert len(model.prompts) == 3
    assert len((tmp_path / "answers.jsonl").read_text().splitlines()) == 1


def test_the_summary_measures_each_method_at_each_distance(tmp_path: Path) -> None:
    asyncio.run(run_study([QUESTION], tmp_path, Model(), "hashing"))
    rows = {row.split()[1]: row.split() for row in summary(tmp_path / "answers.jsonl").splitlines()}
    assert rows["llm_path"][3] == "1.00"  # best choice first
    assert rows["chance"][3:] == ["0.25", "0.00", "1.50"]
