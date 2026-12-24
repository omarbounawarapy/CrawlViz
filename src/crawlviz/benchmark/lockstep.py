"""What makes a benchmark run walk the same pages every time.

A crawl's visit order normally depends on timing: which answer arrived first, when a
timer fired. These wrappers let state decide instead. A page is served, and a node is
scored, only once every consequence of the one before has landed, so a live run and its
(much faster) replay visit the same pages in the same order.
"""

import asyncio
import random
from collections.abc import Callable
from typing import Any, Protocol

from crawlviz.events import Fetcher, LlmSender, RelevanceScorer
from crawlviz.scoring import ScoreStage
from crawlviz.shared import FrontierQueue, Link, Node

# Spin while work is moving through the event loop, back off while waiting on a slow
# LLM call. The wait only costs time; it never decides anything.
SPIN_POLLS = 200
SHORT_PAUSE_POLLS = 1000
SHORT_PAUSE_SECONDS = 0.0005
LONG_PAUSE_SECONDS = 0.005

Condition = Callable[[], bool]


async def wait_until(condition: Condition) -> None:
    polls = 0
    while not condition():
        polls += 1
        if polls < SPIN_POLLS:
            await asyncio.sleep(0)
        elif polls < SHORT_PAUSE_POLLS:
            await asyncio.sleep(SHORT_PAUSE_SECONDS)
        else:
            await asyncio.sleep(LONG_PAUSE_SECONDS)


async def _never() -> None:
    """Waits until the run ends and cancels it."""
    await asyncio.Event().wait()


class BudgetGate:
    """LLM wrapper that never answers a call made once the budget is fetched.

    The last page's links are scored after its fetch, and whether that call
    started before the run was stopped depended on timing: a live run and
    its (much faster) replay disagreed about it, so the replay asked for an
    answer that was never recorded. That call cannot change which pages are
    fetched. In lockstep the fetch count at call time is deterministic, so
    the gate keys on it and the same calls are made live and in replay.
    """

    def __init__(self, llm: LlmSender, budget: int):
        self.inner, self.budget = llm, budget
        self.fetched: Callable[[], int] = lambda: 0  # set by the run: pages fetched so far

    def __getattr__(self, name: str) -> Any:  # Any: whatever the wrapped sender counts
        return getattr(self.inner, name)

    async def send(self, context: Any) -> dict[str, Any]:  # Any: LlmSender's own contract
        if self.fetched() >= self.budget:
            await _never()
        return await self.inner.send(context)


class SpaceFlusher(Protocol):
    async def force_flush(self) -> None: ...


class CountedFlush:
    """NLPService stand-in that commits semantic-space growth by count, not time.

    The space only changes inside ``update_space``, which ScoreStage
    awaits before it moves to the next node, so the growth lands at the same
    point in the scoring sequence on every execution.
    """

    def __init__(self, nlp: RelevanceScorer, updater: SpaceFlusher, every: int):
        self._nlp, self._updater, self._every = nlp, updater, every
        self._nodes = 0

    async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
        return await self._nlp.score_links(links=links, parent=parent)

    async def update_space(self, links: list[Link]) -> None:
        await self._nlp.update_space(links)
        self._nodes += 1
        if self._nodes % self._every == 0:
            await self._updater.force_flush()


class ParkingScoring(ScoreStage):
    """ScoreStage that says when its worker is only waiting for a page.

    The worker takes the best node off its queue and waits for that page to
    be fetched. Waiting for a fetch is not work in progress, so the lockstep
    gate must tell it apart from scoring."""

    _waiting_for: Node | None = None  # the node whose fetch the worker waits for

    @property
    def parked(self) -> bool:
        """True while the worker waits for a page that is not fetched yet.

        It turns False when the node becomes ready, not when the worker
        resumes. In between, the crawler looked quiet, so the next page was
        taken from the frontier before this page's links were scored.
        """
        node = self._waiting_for
        return node is not None and not node.ready.done()

    async def _await_ready(self, node: Node) -> bool | None:
        if node.ready.done():
            return await super()._await_ready(node)
        self._waiting_for = node
        try:
            return await super()._await_ready(node)
        finally:
            self._waiting_for = None


class ScoringQueue(FrontierQueue):
    """Queue of nodes to score that gives one out only once the previous node's
    consequences have landed.

    Otherwise the worker would pick before the children of the node it just scored
    reach the queue, and which node it picked would depend on timing.
    """

    def __init__(self, others_idle: Condition):
        super().__init__()
        self._others_idle = others_idle

    async def get(self) -> Any:  # Any: Nodes and the shutdown sentinel
        await wait_until(self._others_idle)
        return await super().get()


class QuietQueue(FrontierQueue):
    """Frontier whose ``get`` pops only once the crawler is quiet.

    A worker blocked in ``get`` takes whichever node arrives first, so the
    page it fetches depended on the order children reached the queue, which
    varies with event-loop scheduling (a live LLM call and a cached answer
    interleave differently). Waiting for quiet and then popping lets the
    queue choose among all of the previous page's children by priority.
    """

    def __init__(self, quiet: Condition):
        super().__init__()
        self._quiet = quiet

    async def get(self) -> Any:  # Any: Nodes and the shutdown sentinel
        await wait_until(lambda: self._quiet() and not self.empty())
        return self.get_nowait()


class LockstepFetcher:
    """Fetcher wrapper: a page is served only once the crawler is quiet.

    Quiet means every consequence of the previous page has landed: its
    scoring (live LLM calls included), priority calculation, retries and the
    new frontier nodes. Only state decides, so the visit order depends on the
    answers and not on how fast they arrived.
    """

    def __init__(self, fetcher: Fetcher, fetched: Callable[[], int], budget: int):
        self._fetcher, self._fetched, self._budget = fetcher, fetched, budget
        self.quiet: Condition = lambda: False  # set once the stages it watches exist

    async def emit_request(self, params: dict[str, Any]) -> str:  # Any: Fetcher's own contract
        await wait_until(self.quiet)
        if self._fetched() >= self._budget:
            # The budget is spent. Without this, nodes the cheap tiers score
            # without an LLM call kept the crawler quiet and it fetched on
            # until one needed the LLM (hundreds of pages past the budget).
            await _never()
        return await self._fetcher.emit_request(params)

    async def close(self) -> None:
        await self._fetcher.close()


class NoJitter(random.Random):
    """Politeness jitter is for live sites; a frozen graph needs none."""

    def uniform(self, a: float, b: float) -> float:
        return 0.0
