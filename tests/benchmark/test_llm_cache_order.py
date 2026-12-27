import asyncio
from pathlib import Path
from typing import Any, cast

from crawlviz.benchmark.llm_cache import CachedLlm
from crawlviz.llm import LlmContext


class _Ctx:
    def get_llm_type(self) -> str:
        return "t"

    def get_model_information(self) -> str:
        return "m"

    def get_prompt(self) -> str:
        return "p"

    def get_usage(self) -> tuple[int, int]:
        return (3, 4)


class _Inner:
    def __init__(self, answers: list[dict[str, Any]]) -> None:
        self.answers = list(answers)

    async def send(self, context: object) -> dict[str, Any]:
        return self.answers.pop(0)


def test_empty_then_retry_replays_in_order(tmp_path: Path) -> None:
    path = tmp_path / "c.jsonl"
    live = CachedLlm(_Inner([{}, {"ok": 1}]), path)
    got = [asyncio.run(live.send(cast(LlmContext, _Ctx()))) for _ in range(2)]
    assert got == [{}, {"ok": 1}]
    replay = CachedLlm(_Inner([]), path, replay_only=True)
    again = [asyncio.run(replay.send(cast(LlmContext, _Ctx()))) for _ in range(2)]
    assert again == [{}, {"ok": 1}]
    assert not replay.replay_misses
    assert (replay.input_tokens, replay.output_tokens) == (6, 8)
