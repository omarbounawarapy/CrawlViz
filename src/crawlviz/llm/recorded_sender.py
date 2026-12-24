"""Records the calls of an LLM that is not a provider, such as the scripted one."""

import logging
import time
from datetime import UTC, datetime
from typing import Any

from crawlviz.events import LlmSender

from .call_log import CallTiming, LlmCallLog, legacy_request
from .llm_context import LlmContext
from .types import TokenUsage

logger = logging.getLogger(__name__)


class RecordedSender:
    """Passes every prompt to ``sender`` and records the call under the names given, not those
    in the blueprint: the provider it names was never asked."""

    def __init__(
        self, sender: LlmSender, call_log: LlmCallLog, *, provider: str, model: str
    ) -> None:
        self._sender = sender
        self._call_log = call_log
        self._names = {"provider": provider, "model": model}

    # Any: the parsed reply, a JSON object.
    async def send(self, context: LlmContext) -> dict[str, Any]:
        request = legacy_request(context, temperature=None, max_tokens=None)
        started_at, started = datetime.now(UTC), time.monotonic()
        result = await self._sender.send(context)
        latency_ms = (time.monotonic() - started) * 1000
        timing = CallTiming(started_at=started_at, attempts=1, latency_ms=latency_ms)
        try:
            await self._call_log.call_answered(
                request.model_copy(update=self._names), result, TokenUsage(), timing
            )
        except OSError as error:
            logger.warning("The answer is kept, but its call was not recorded: %s", error)
        return result
