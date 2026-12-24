import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from crawlviz.shared import BackgroundTasks

logger = logging.getLogger(__name__)

# How long stop() waits for room in a full queue before it cancels the workers.
SHUTDOWN_PUT_TIMEOUT_SECONDS = 5.0


class _ShutdownSentinel:
    """Pushed onto a pipeline's queue to wake a blocked worker for
    shutdown. A dedicated type (not None/object()) so it's unambiguous
    even for pipelines whose queue legitimately carries None-like items.

    Comparable against anything and always sorts first -- this is what
    lets it be pushed safely into an `asyncio.PriorityQueue` (e.g.
    ScoreStage's queue of bare Nodes, ExtractStage's queue of
    (Node, content) tuples) without heapq raising when it compares this
    sentinel against a real queue item. Combined with Node.__lt__
    returning NotImplemented for non-Node operands (see src/crawlviz/shared/node.py),
    both comparison directions resolve safely.
    """

    __slots__ = ()

    def __repr__(self) -> str:
        return "<pipeline-shutdown-sentinel>"

    def __lt__(self, other: object) -> bool:
        return True

    def __le__(self, other: object) -> bool:
        return True

    def __gt__(self, other: object) -> bool:
        return False

    def __ge__(self, other: object) -> bool:
        return False

    def __eq__(self, other: object) -> bool:
        return other is self

    def __hash__(self) -> int:
        return id(self)


SHUTDOWN = _ShutdownSentinel()


class BasePipeline:
    """Shared queue/worker/start/stop lifecycle for event-consuming pipelines.

    This exists because two pipelines (StorageSink, RetryStage)
    independently hand-rolled this exact scaffolding and both silently
    got it wrong -- `put()` bypassed `self.queue` entirely, making
    `worker()`/`max_concurrency` dead code. It also exists because most
    of the *other* pipelines had no reliable way to stop their worker
    loop: the common pattern was

        while self.event_broker.running:
            event = await self.queue.get()
            ...

    which only re-checks `running` *after* `queue.get()` unblocks. Once
    a crawl's stop conditions are met and no more events are coming, a
    pipeline sitting on an empty queue blocks forever -- which is
    exactly why `Crawler.start()`'s `asyncio.gather(*tasks)` wasn't
    reliably completing even after a crawl had genuinely finished (see
    `StopController`, ironically, for a pipeline that could hang
    itself this way, and `nlp/space_updater.py`'s docstring for the
    same class of bug outside the pipeline system entirely).

    Subclasses:
        - set `self.queue` themselves in their own `__init__` (before or
          after calling `super().__init__()` -- order doesn't matter,
          `start()`/`stop()` only look at `self.queue` once running).
          Use `asyncio.Queue()` by default, or `asyncio.PriorityQueue()`
          where ordering matters (e.g. by node priority).
        - implement `async def _process(self, item, worker_id) -> None`
          with whatever previously lived inside their `worker()` loop's
          `try` block -- handler dispatch, emitting a completion event,
          catching a specific exception type to emit a specific
          `XFailedEvent`, etc. This is a mechanical extraction of
          existing behavior, not a rewrite of it: the loop, the sentinel
          check, and `task_done()` now live here instead.
        - may override `put()` for pre-processing before enqueueing
          (several pipelines emit an "enqueued" trace event first, or
          enqueue a derived work item rather than the raw event).

    `stop()` pushes one `SHUTDOWN` sentinel per worker so every worker
    wakes immediately instead of waiting for a real event that might
    never come, and exits cleanly. `EventBroker._shutdown()` calls this
    on every registered consumer once the crawl ends -- regardless of
    whether that particular pipeline is individually subscribed to
    StopCrawlEvent -- so this no longer needs to be wired by hand per
    pipeline.
    """

    # Set by each subclass. Any: a stage queues its own kind of item and handles its own events.
    queue: asyncio.Queue[Any]
    handlers: dict[type, Callable[[Any], Awaitable[None]]]

    def __init__(self, max_concurrency: int = 1):
        self.max_concurrency = max_concurrency
        self.workers: list[asyncio.Task[None]] = []
        self._items_in_process = 0
        # Subclasses are expected to set self.queue themselves.

    @property
    def has_pending_work(self) -> bool:
        """True while an item is queued or a worker is handling one."""
        return self._items_in_process > 0 or not self.queue.empty()

    @property
    def event_types(self) -> tuple[type, ...]:
        """The events the crawl subscribes this pipeline to: the keys of its
        `handlers` table, so the two cannot disagree. A pipeline that
        dispatches another way overrides this."""
        return tuple(self.handlers)

    async def put(self, event: Any) -> None:
        await self.queue.put(event)

    async def start(self) -> None:
        self._pool_closed = False
        self._pool_next_id = 0
        self.workers = []
        self._background = BackgroundTasks()
        self._pool_spawn(self.max_concurrency)
        # resize() may add workers while running; wait for those too.
        while True:
            pending = [w for w in self.workers if not w.done()]
            if not pending:
                break
            # A worker cancelled by a timed-out stop() ends here without raising.
            await asyncio.gather(*pending, return_exceptions=True)
        await self._background.cancel_all()

    def _pool_spawn(self, count: int) -> None:
        for _ in range(count):
            self.workers.append(asyncio.create_task(self._worker_loop(self._pool_next_id)))
            self._pool_next_id += 1

    def resize(self, workers: int) -> None:
        """Change the worker count of a running pipeline. Growing starts
        workers at once; shrinking queues one SHUTDOWN per surplus worker,
        so it takes effect once the items ahead of it are handled."""
        if workers < 1:
            raise ValueError("workers must be at least 1")
        if getattr(self, "_pool_closed", False) or not hasattr(self, "_pool_next_id"):
            self.max_concurrency = workers
            return
        delta = workers - self.max_concurrency
        self.max_concurrency = workers
        if delta > 0:
            self._pool_spawn(delta)
        else:
            for _ in range(-delta):
                try:
                    self.queue.put_nowait(SHUTDOWN)
                except asyncio.QueueFull:
                    self._background.spawn(
                        self.queue.put(SHUTDOWN), name=f"{type(self).__name__}-shrink-shutdown"
                    )

    async def stop(self) -> None:
        """Wake every worker so start() returns, even if the queue would
        otherwise sit empty forever. Safe to call more than once.
        """
        self._pool_closed = True
        for _ in range(self.max_concurrency):
            if not await self._put_shutdown():
                return

    async def _put_shutdown(self) -> bool:
        """Queue one SHUTDOWN without blocking on a full queue forever.
        When no room appears in time the workers are stuck: cancel them and
        report False, so a hung stage cannot keep the crawl running."""
        try:
            self.queue.put_nowait(SHUTDOWN)
            return True
        except asyncio.QueueFull:
            pass
        try:
            await asyncio.wait_for(self.queue.put(SHUTDOWN), SHUTDOWN_PUT_TIMEOUT_SECONDS)
            return True
        except TimeoutError:
            logger.error(
                "%s queue stayed full for %.1fs while stopping; cancelling its workers",
                type(self).__name__,
                SHUTDOWN_PUT_TIMEOUT_SECONDS,
            )
            for worker in self.workers:
                worker.cancel()
            return False

    async def _worker_loop(self, worker_id: int) -> None:
        while True:
            item = await self.queue.get()
            self._items_in_process += 1
            try:
                if item is SHUTDOWN:
                    break
                await self._process(item, worker_id)
            except Exception:
                # Last-resort safety net. Pipelines that need to emit a
                # specific XFailedEvent on a specific exception type
                # should catch it inside their own _process() -- this
                # only catches something escaping that.
                logger.exception(
                    "%s worker %d failed processing %s",
                    type(self).__name__,
                    worker_id,
                    type(item).__name__,
                )
            finally:
                self._items_in_process -= 1
                self.queue.task_done()

    async def _process(self, item: Any, worker_id: int) -> None:
        raise NotImplementedError
