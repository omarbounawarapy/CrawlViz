import asyncio

import numpy as np

from crawlviz.nlp.buffer_manager import BufferManager
from crawlviz.nlp.expansion_prompt_builder import ExpansionConfig, ExpansionPromptBuilder
from crawlviz.nlp.space_updater import SpaceUpdater
from crawlviz.nlp.vector_space import VectorSpace


def test_prompt_honours_max_sentences_for_dict_and_dataclass() -> None:
    b = ExpansionPromptBuilder()
    p = b.build("cats", {"num_descriptions": 3, "style": "rich", "max_sentences": 4})
    assert "4 sentence(s) max" in p and "Generate 3 " in p
    assert "2 sentence(s) max" in b.build("cats", ExpansionConfig())
    assert "2 sentence(s) max" in b.build("cats")
    assert "Return ONLY valid JSON" in p and '"target"' in p


class _Nlp:
    def __init__(self) -> None:
        self.space: VectorSpace | None = VectorSpace(dim=2)

    def save_space(self) -> None:
        pass

    def space_size(self) -> int:
        return len(self.get_space())

    def get_space(self) -> VectorSpace:
        assert self.space is not None
        return self.space


def test_threshold_triggers_flush_before_interval() -> None:
    async def run() -> int:
        buf = BufferManager(max_size=100)
        nlp = _Nlp()
        up = SpaceUpdater(nlp, buf, flush_interval=3600, flush_threshold=3)
        task = asyncio.create_task(up.start())
        await buf.add_batch([(f"k{i}", np.zeros(2), {}) for i in range(3)])
        for _ in range(40):
            if nlp.space_size() == 3:
                break
            await asyncio.sleep(0.1)
        early = nlp.space_size()
        up.stop()
        await task
        return early

    assert asyncio.run(run()) == 3
