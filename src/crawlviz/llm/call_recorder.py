"""Records every LLM call: running totals for the crawl and `llm_calls.jsonl` lines.

The totals feed the live cost figures (R-COST-LIVE); the file feeds the "Why"
tab (R-WHY) through the runs API (ADR 12). The rendered prompt and the raw
reply hold page text, so they are written only when `store_text` is set.
"""

import asyncio
import logging
import os
import threading
from pathlib import Path
from typing import Final

from pydantic import BaseModel, ConfigDict, Field

from crawlviz.shared import redact_secrets

from .call_budget import CallBudget
from .cost_table import CostTable
from .types import FAILED_OUTCOMES, CallOutcome, LlmCallRecord, TokenUsage

logger = logging.getLogger(__name__)

LLM_CALLS_FILE_NAME = "llm_calls.jsonl"
# Longest prompt or reply text a line keeps (SEC-2: crawled text is bounded on disk).
MAX_STORED_TEXT_CHARS: Final = 200_000
# Longest error text a line keeps.
MAX_STORED_ERROR_CHARS: Final = 4_096
# Text is masked before it is cut, so a key the cut would split is still masked; masking
# reads at most this many times the cap, which bounds its cost.
MASK_WINDOW_FACTOR: Final = 2
# The file holds prompts and replies, so only its owner may read it (SEC-3).
CALL_FILE_MODE: Final = 0o600
APPEND_FLAGS: Final = os.O_WRONLY | os.O_CREAT | os.O_APPEND | getattr(os, "O_NOFOLLOW", 0)


class LlmCallTotals(BaseModel):
    """What a crawl's LLM calls have used so far.

    Attributes:
        calls: Calls that reached the provider; cache hits and unsent calls are not counted.
        cache_hits: Answers served from the cache.
        failed_calls: Calls with no valid answer, cache hits included; a call the crawl
            cancelled is not a failure.
        input_tokens, output_tokens: Tokens the provider used; cache hits add none.
        repaired_calls: Calls whose answer passed only after the repair attempt.
        estimated_cost_usd: Sum over calls with a known price; None while none has one.
        calls_without_price: Calls left out of the estimate for want of a price.
        budget_calls: The crawl's call cap; None for no cap.
        remaining_calls: Calls left under the cap; None for no cap.
        outcomes: Calls by how they ended, every outcome listed, cache hits included.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    calls: int = Field(default=0, ge=0)
    cache_hits: int = Field(default=0, ge=0)
    failed_calls: int = Field(default=0, ge=0)
    repaired_calls: int = Field(default=0, ge=0)
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    estimated_cost_usd: float | None = None
    calls_without_price: int = Field(default=0, ge=0)
    budget_calls: int | None = None
    remaining_calls: int | None = None
    outcomes: dict[CallOutcome, int] = Field(default_factory=lambda: dict.fromkeys(CallOutcome, 0))


class LlmCallRecorder:
    """Prices each call record, adds it to the totals and appends it to the file.

    Args:
        path: The `llm_calls.jsonl` file, or None to keep totals only.
        cost_table: Prices for the estimate; None leaves every cost unknown.
        budget_calls: The crawl's call cap, for `remaining_calls`.
        store_text: Keep the rendered prompt and raw reply in the file.
        budget: Charged the tokens and estimated cost of each call that reached
            the provider, so its token and cost caps hold; None charges nothing.
    """

    def __init__(
        self,
        path: Path | None,
        *,
        cost_table: CostTable | None = None,
        budget_calls: int | None = None,
        store_text: bool = False,
        budget: CallBudget | None = None,
    ) -> None:
        self.path = path
        self.budget = budget
        self.cost_table = CostTable() if cost_table is None else cost_table
        self.store_text = store_text
        self._totals = LlmCallTotals(budget_calls=budget_calls, remaining_calls=budget_calls)
        self._write_lock = asyncio.Lock()

    @property
    def totals(self) -> LlmCallTotals:
        return self._totals

    def price(self, record: LlmCallRecord) -> LlmCallRecord:
        """`record` with its estimated cost filled in when it has none."""
        if record.cost_usd is not None:
            return record
        if record.cache_hit:
            return record.model_copy(update={"cost_usd": 0.0})
        usage = TokenUsage(input_tokens=record.input_tokens, output_tokens=record.output_tokens)
        cost = self.cost_table.estimate_cost_usd(record.provider, record.model, usage)
        return record.model_copy(update={"cost_usd": cost})

    async def record(self, record: LlmCallRecord) -> LlmCallRecord:
        """Price `record`, count it and append it to the file.

        Returns the priced record as it is stored: secrets redacted, and the prompt and
        reply left out unless `store_text` is set, so no caller gets more than the file.

        Raises:
            OSError: If the file cannot be written; the totals still count the call.
        """
        priced = self.price(record)
        self._totals = _add(self._totals, priced)
        if self.budget is not None and _reached_provider(priced):
            self.budget.charge(priced.input_tokens, priced.output_tokens, priced.cost_usd)
        async with self._write_lock:  # keeps this recorder's lines in call order
            # Masking long text takes milliseconds, so it runs off the event loop.
            stored = await asyncio.to_thread(_for_storage, priced, keep_text=self.store_text)
            if self.path is not None:
                await self._append(self.path, stored.model_dump_json() + "\n")
        return stored

    async def _append(self, path: Path, line: str) -> None:
        try:
            await asyncio.to_thread(_append_line, path, line)
        except OSError:
            logger.exception("Could not append an LLM call record to %s", path)
            raise


def _add(totals: LlmCallTotals, record: LlmCallRecord) -> LlmCallTotals:
    # A cache hit, or a call that never reached the provider, spends no call and no tokens;
    # its record keeps the original counts.
    spent = 0 if not _reached_provider(record) else 1
    calls = totals.calls + spent
    cost = totals.estimated_cost_usd
    if record.cost_usd is not None:
        cost = (cost or 0.0) + record.cost_usd
    remaining = None if totals.budget_calls is None else max(0, totals.budget_calls - calls)
    return totals.model_copy(
        update={
            "calls": calls,
            "cache_hits": totals.cache_hits + int(record.cache_hit),
            "failed_calls": totals.failed_calls + int(record.outcome in FAILED_OUTCOMES),
            "repaired_calls": totals.repaired_calls + int(record.outcome is CallOutcome.REPAIRED),
            "input_tokens": totals.input_tokens + spent * record.input_tokens,
            "output_tokens": totals.output_tokens + spent * record.output_tokens,
            "estimated_cost_usd": cost,
            "calls_without_price": totals.calls_without_price + int(record.cost_usd is None),
            "remaining_calls": remaining,
            "outcomes": {**totals.outcomes, record.outcome: totals.outcomes[record.outcome] + 1},
        }
    )


def _reached_provider(record: LlmCallRecord) -> bool:
    """Whether the call may have cost money: not a cache hit, and at least one attempt sent."""
    return not record.cache_hit and record.attempts > 0


def _for_storage(record: LlmCallRecord, *, keep_text: bool) -> LlmCallRecord:
    return record.model_copy(
        update={
            "error": _masked_then_cut(record.error, MAX_STORED_ERROR_CHARS),
            "rendered_prompt": (
                _masked_then_cut(record.rendered_prompt, MAX_STORED_TEXT_CHARS)
                if keep_text
                else None
            ),
            "raw_reply": (
                _masked_then_cut(record.raw_reply, MAX_STORED_TEXT_CHARS) if keep_text else None
            ),
        }
    )


def _masked_then_cut(text: str | None, limit: int) -> str | None:
    """``text`` with secrets masked, then cut to ``limit`` with a note of how much went."""
    if text is None:
        return None
    window = text[: limit * MASK_WINDOW_FACTOR]
    masked = redact_secrets(window)
    if len(masked) <= limit and len(window) == len(text):
        return masked
    cut = len(text) - len(window) + len(masked) - limit
    return f"{masked[:limit]}[cut: {cut} more characters]"


# One lock per call file, so recorders that share a file never interleave a line.
_FILE_LOCKS: dict[Path, threading.Lock] = {}
_FILE_LOCKS_GUARD = threading.Lock()


def _file_lock(path: Path) -> threading.Lock:
    with _FILE_LOCKS_GUARD:
        return _FILE_LOCKS.setdefault(path.resolve(), threading.Lock())


def _append_line(path: Path, line: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with _file_lock(path):
        descriptor = os.open(path, APPEND_FLAGS, CALL_FILE_MODE)
        with os.fdopen(descriptor, "a", encoding="utf-8") as file:
            file.write(line)
