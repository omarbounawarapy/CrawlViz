"""A replayed run answers prompts from its recording and says which it cannot answer."""

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from crawlviz.llm import (
    LLM_CALLS_FILE_NAME,
    AnswerNotRecordedError,
    LlmCallLog,
    LlmCallRecord,
    LlmCallRecorder,
    LlmContext,
    RecordedAnswers,
    ReplayedLlm,
)
from crawlviz.llm.call_log import legacy_request
from crawlviz.llm.types import CallOutcome


def _context(prompt: str) -> LlmContext:
    return LlmContext("groq", "m", prompt)


def _call(prompt: str, reply: str | None, outcome: CallOutcome = CallOutcome.OK) -> LlmCallRecord:
    request = legacy_request(_context(prompt), temperature=None, max_tokens=None)
    return LlmCallRecord(
        started_at=datetime.now(UTC),
        provider="groq",
        model="m",
        prompt_hash=request.prompt_hash,
        latency_ms=900,
        attempts=1,
        input_tokens=500,
        outcome=outcome,
        raw_reply=reply,
    )


class _Model:
    def __init__(self) -> None:
        self.asked: list[str] = []

    async def send(self, context: LlmContext) -> dict[str, object]:
        self.asked.append(context.get_prompt())
        return {"from": "model"}


async def test_a_recorded_prompt_costs_no_call_and_no_tokens(tmp_path: Path) -> None:
    recorder = LlmCallRecorder(tmp_path / LLM_CALLS_FILE_NAME, store_text=True)
    answers = RecordedAnswers([_call("a", '{"score": 7}')])

    reply = await ReplayedLlm(answers, LlmCallLog(recorder)).send(_context("a"))

    totals = recorder.totals
    assert reply == {"score": 7}
    assert (totals.calls, totals.cache_hits, totals.input_tokens) == (0, 1, 0)
    (line,) = (tmp_path / LLM_CALLS_FILE_NAME).read_text(encoding="utf-8").splitlines()
    assert json.loads(line)["cache_hit"] is True


async def test_replies_to_one_prompt_come_in_order_then_the_last_again() -> None:
    answers = RecordedAnswers([_call("a", '{"n": 1}'), _call("a", '{"n": 2}')])
    llm = ReplayedLlm(answers, LlmCallLog(LlmCallRecorder(None)))

    assert [(await llm.send(_context("a")))["n"] for _ in range(3)] == [1, 2, 2]


async def test_a_prompt_without_an_answer_is_counted_and_refused() -> None:
    recorder = LlmCallRecorder(None)
    llm = ReplayedLlm(RecordedAnswers([]), LlmCallLog(recorder))

    with pytest.raises(AnswerNotRecordedError):
        await llm.send(_context("new"))

    totals = recorder.totals
    assert (totals.calls, totals.failed_calls) == (0, 0)
    assert totals.outcomes[CallOutcome.NOT_RECORDED] == 1


class _FullDisk(LlmCallRecorder):
    async def record(self, record: LlmCallRecord) -> LlmCallRecord:
        raise OSError(28, "No space left on device")


async def test_a_full_disk_changes_neither_an_answer_nor_a_missing_one() -> None:
    llm = ReplayedLlm(RecordedAnswers([_call("a", '{"n": 1}')]), LlmCallLog(_FullDisk(None)))

    assert await llm.send(_context("a")) == {"n": 1}
    with pytest.raises(AnswerNotRecordedError):
        await llm.send(_context("b"))


async def test_the_model_is_asked_only_for_what_was_not_recorded() -> None:
    model = _Model()
    answers = RecordedAnswers([_call("a", '{"score": 7}')])
    llm = ReplayedLlm(answers, LlmCallLog(LlmCallRecorder(None)), model)

    replies = [await llm.send(_context(prompt)) for prompt in ("a", "new")]

    assert replies == [{"score": 7}, {"from": "model"}]
    assert model.asked == ["new"]


@pytest.mark.parametrize(
    ("reply", "outcome"),
    [
        ("{}", CallOutcome.INVALID_OUTPUT),
        (None, CallOutcome.OK),
        ('{"score": 7}[cut: 9 more characters]', CallOutcome.OK),
        ("[1]", CallOutcome.OK),
    ],
)
def test_a_reply_that_cannot_be_used_is_left_out(reply: str | None, outcome: CallOutcome) -> None:
    assert len(RecordedAnswers([_call("a", reply, outcome)])) == 0
