"""Answers a crawl's prompts with what the LLM said in an earlier run.

A run records each call in its `llm_calls.jsonl`: the hash of the prompt and the reply.
A prompt that is asked again, word for word, gets the recorded reply, so a changed setting
can be tried without paying for the calls twice. The temperature and the token limit are
not compared: the reply is the one the run got.
"""

import json
import logging
import time
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from crawlviz.events import LlmSender

from .call_log import CallTiming, LlmCallLog, legacy_request
from .llm_context import LlmContext
from .types import CallOutcome, LlmCallError, LlmCallRecord, TokenUsage

logger = logging.getLogger(__name__)

Reply = dict[str, Any]  # Any: the parsed reply, a JSON object


class AnswerNotRecordedError(LlmCallError):
    """The run being replayed never got an answer to this prompt, and no model may be asked."""

    def __init__(self) -> None:
        super().__init__(
            "The replayed run holds no answer to this prompt",
            outcome=CallOutcome.NOT_RECORDED,
            attempts=0,
            latency_ms=0,
        )


class RecordedAnswers:
    """The usable replies among ``calls``, by prompt.

    A prompt answered more than once gives its replies in the order they came, then the last
    one again. Failed calls and replies that were cut when they were stored are left out.
    """

    def __init__(self, calls: Iterable[LlmCallRecord]) -> None:
        self._replies: dict[str, list[str]] = {}
        self._served: dict[str, int] = {}
        for call in calls:
            if call.prompt_hash and call.raw_reply and _is_reply(call):
                self._replies.setdefault(call.prompt_hash, []).append(call.raw_reply)

    def __len__(self) -> int:
        """How many prompts have an answer."""
        return len(self._replies)

    def next_reply(self, prompt_hash: str | None) -> Reply | None:
        """The next reply recorded for the prompt, or None when there is none."""
        replies = self._replies.get(prompt_hash or "")
        if not replies or prompt_hash is None:
            return None
        served = self._served.get(prompt_hash, 0)
        self._served[prompt_hash] = served + 1
        reply: Reply = json.loads(replies[min(served, len(replies) - 1)])
        return reply


def _is_reply(call: LlmCallRecord) -> bool:
    if call.outcome not in (CallOutcome.OK, CallOutcome.REPAIRED):
        return False
    try:
        return isinstance(json.loads(call.raw_reply or ""), dict)
    except ValueError:
        return False


@dataclass(frozen=True)
class AnswerReplay:
    """The answers a crawl replays, and whether the model is asked for those that are missing."""

    answers: RecordedAnswers
    ask_model_when_missing: bool = False


@contextmanager
def _record_may_fail() -> Iterator[None]:
    """Log a record that cannot be written; the replayed answer stands without it."""
    try:
        yield
    except OSError as error:
        logger.warning("A replayed call could not be recorded: %s", error)


class ReplayedLlm:
    """Sends recorded answers, each recorded as a cache hit of this crawl.

    A prompt without one goes to ``model``, which records its own calls. Without a model it
    is recorded as `CallOutcome.NOT_RECORDED` and refused.
    """

    def __init__(
        self, answers: RecordedAnswers, call_log: LlmCallLog, model: LlmSender | None = None
    ) -> None:
        self._answers = answers
        self._call_log = call_log
        self._model = model

    async def send(self, context: LlmContext) -> Reply:
        """The recorded reply to the context's prompt.

        Raises:
            AnswerNotRecordedError: If there is none and no model to ask.
        """
        started_at, started = datetime.now(UTC), time.monotonic()
        request = legacy_request(context, temperature=None, max_tokens=None)
        reply = self._answers.next_reply(request.prompt_hash)
        if reply is None and self._model is not None:
            answer: Reply = await self._model.send(context)
            return answer
        self._call_log.call_started(request)
        if reply is None:
            error = AnswerNotRecordedError()
            with _record_may_fail():
                await self._call_log.call_failed(request, error, started_at)
            raise error
        latency_ms = (time.monotonic() - started) * 1000
        timing = CallTiming(started_at=started_at, attempts=0, latency_ms=latency_ms)
        with _record_may_fail():
            await self._call_log.call_answered(request, reply, TokenUsage(), timing, cache_hit=True)
        return reply
