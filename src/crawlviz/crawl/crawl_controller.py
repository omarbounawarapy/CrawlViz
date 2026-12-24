"""The one current crawl: start it, stop it, and say where it is in its life.

Only one crawl runs at a time. A stop works in two phases: the crawl is asked to stop the
way a stop condition does (a StopCrawlEvent, see ``stop_controller.py``), so every stage
drains and flushes, and the controller waits for it to end; only if it does not end in time
is the task cancelled, and the controller waits for its cleanup too. Cancellation works even
when a stage is stuck mid-request, and the crawl's own cleanup (``crawler.py``) still runs.

How the last crawl ended (finished, stopped or failed, with a plain-words message for a
failure) is kept until the next one starts, with its id and final status board. The
controller never imports the web layer: the API routes parse a request, call it and map
the result.
"""

import asyncio
import logging
from collections.abc import Callable
from dataclasses import dataclass, replace
from http import HTTPStatus
from typing import Any, Literal, Protocol

from crawlviz.contracts import CrawlState, StatusBoardSnapshot
from crawlviz.crawl.run_mode import RunMode
from crawlviz.crawl.ui_layer import crawl_stream_url
from crawlviz.shared import CrawlvizError, ErrorCode

logger = logging.getLogger(__name__)

# How long past the crawl's own shutdown grace a requested stop may take before the task is
# cancelled.
STOP_DRAIN_MARGIN_SECONDS = 5.0
# How long a cancelled crawl gets to run its cleanup.
CANCEL_CLEANUP_SECONDS = 10.0

EndState = Literal["finished", "stopped", "failed"]


class RunnableCrawl(Protocol):
    """What the controller needs from a crawl; `Crawler` has it, and so do test doubles."""

    async def start(self) -> None: ...


CrawlFactory = Callable[[], RunnableCrawl]


class CrawlNotRunningError(CrawlvizError):
    """A request named a crawl that is not the one running."""

    code = ErrorCode.CRAWL_NOT_RUNNING
    http_status = HTTPStatus.CONFLICT

    def __init__(self, crawl_id: str) -> None:
        super().__init__(
            f"The crawl {crawl_id} is not running, so it cannot be stopped or changed. "
            "Refresh the page to see the crawl's current state.",
            params={"crawl_id": crawl_id},
        )


class CrawlAlreadyRunningError(CrawlvizError):
    """A crawl was started while another one runs."""

    code = ErrorCode.CRAWL_ALREADY_RUNNING
    http_status = HTTPStatus.CONFLICT

    def __init__(self) -> None:
        super().__init__("A crawl is already running")


@dataclass(frozen=True)
class CrawlOutcome:
    """How the last crawl ended, with its id, mode, final status board and page counts."""

    template: str
    state: EndState
    error_type: str | None = None
    message: str | None = None
    crawl_id: str | None = None
    board: StatusBoardSnapshot | None = None
    pages: dict[str, int] | None = None
    run_mode: RunMode | None = None


@dataclass(frozen=True)
class StopResult:
    """What a stop request did: `graceful` is None when nothing was running."""

    stopped: bool
    graceful: bool | None = None


@dataclass(frozen=True)
class CrawlStatus:
    """Where the current crawl is, read once for the status routes.

    While a crawl runs, `crawl_id` and `board` are its own and `llm_calls` (the call
    budget's snapshot) and `queues` (items waiting per stage key) are filled when the crawl
    has them. `pages` counts the pages found and fetched. `run_mode` is None while the crawl
    is built. Once the crawl ended, `crawl_id`, `run_mode`, `board` and `pages` are the last
    crawl's. `stream_url` is where the running crawl's live feed is, None without one.
    """

    running: bool
    state: CrawlState
    crawl_id: str | None
    run_mode: RunMode | None
    board: StatusBoardSnapshot | None
    pages: dict[str, int] | None
    # Any: CallBudget.snapshot() and Crawler.queue_depths() are plain JSON dicts.
    llm_calls: dict[str, Any] | None
    queues: dict[str, Any] | None
    stream_url: str | None
    last_outcome: CrawlOutcome | None


def failed_outcome(template_name: str, error: Exception) -> CrawlOutcome:
    """A failure in plain words. The exception text stays in the log: it can hold URLs or
    keys, which must not reach the UI."""
    error_type = type(error).__name__
    return CrawlOutcome(
        template=template_name,
        state="failed",
        error_type=error_type,
        message=(
            f"The crawl of {template_name} stopped because of an internal error ({error_type}). "
            "The backend log has the details. Fix the cause, then start the crawl again."
        ),
    )


def crawl_identity(crawl: object) -> tuple[str | None, StatusBoardSnapshot | None]:
    """The crawl's id and its status board as it is now; None for what the crawl lacks."""
    status_board = getattr(crawl, "status_board", None)
    return (
        getattr(crawl, "crawl_id", None),
        status_board.snapshot() if status_board is not None else None,
    )


def page_counts(crawl: object) -> dict[str, int] | None:
    """Pages the crawl has found and fetched; None when it does not count them yet."""
    counts: dict[str, int] | None = crawl.page_counts() if hasattr(crawl, "page_counts") else None
    return counts


async def _ended_within(task: "asyncio.Task[None]", seconds: float) -> bool:
    """Wait for `task` to end, without raising whatever it ended with."""
    done, _ = await asyncio.wait({task}, timeout=seconds)
    return bool(done)


class CrawlController:
    """Holds the current crawl, its task and how the last one ended.

    Args:
        stop_drain_margin_seconds: Time past the crawl's shutdown grace a stop may take
            before the task is cancelled.
        cancel_cleanup_seconds: Time a cancelled crawl gets to run its cleanup.
    """

    def __init__(
        self,
        *,
        stop_drain_margin_seconds: float = STOP_DRAIN_MARGIN_SECONDS,
        cancel_cleanup_seconds: float = CANCEL_CLEANUP_SECONDS,
    ) -> None:
        self.stop_drain_margin_seconds = stop_drain_margin_seconds
        self.cancel_cleanup_seconds = cancel_cleanup_seconds
        self.task: asyncio.Task[None] | None = None
        # Any: the live Crawler, whose optional parts (status board, budget, queues, live
        # settings, key manager) are read with getattr so test doubles may leave them out.
        self.crawl: Any = None
        self.last_outcome: CrawlOutcome | None = None
        self.stop_requested = False
        # The id the current crawl was started with, known before the crawl is built.
        self.requested_crawl_id: str | None = None
        # A stop started by `begin_stop`, kept so the task is not garbage collected.
        self.stop_task: asyncio.Task[StopResult] | None = None

    @property
    def running(self) -> bool:
        return self.task is not None and not self.task.done()

    def state(self) -> CrawlState:
        """Where the crawl is in its life: the end state of the last one when none runs."""
        if self.running:
            if self.stop_requested:
                return "stopping"
            return "running" if self.crawl is not None else "starting"
        return self.last_outcome.state if self.last_outcome is not None else "idle"

    def status(self) -> CrawlStatus:
        """The crawl's state, id and board, with its call budget and queues while it runs."""
        running = self.running
        # Any: the live Crawler or a test double, as for `self.crawl`.
        crawl: Any = self.crawl if running else None
        budget = getattr(crawl, "call_budget", None)
        feed_port = getattr(crawl, "ui_port", None)
        last = self.last_outcome
        run_mode: RunMode | None = None
        if running:
            crawl_id, board = self.crawl_id, crawl_identity(crawl)[1]
            pages, run_mode = page_counts(crawl), getattr(crawl, "run_mode", None)
        elif last is not None:
            crawl_id, board, pages = last.crawl_id, last.board, last.pages
            run_mode = last.run_mode
        else:
            crawl_id, board, pages = None, None, None
        return CrawlStatus(
            running=running,
            state=self.state(),
            crawl_id=crawl_id,
            run_mode=run_mode,
            board=board,
            pages=pages,
            llm_calls=budget.snapshot() if budget is not None else None,
            queues=crawl.queue_depths() if hasattr(crawl, "queue_depths") else None,
            stream_url=crawl_stream_url(feed_port) if feed_port is not None else None,
            last_outcome=last,
        )

    def refuse_if_running(self) -> None:
        """Raises:
        CrawlAlreadyRunningError: If a crawl is running."""
        if self.running:
            raise CrawlAlreadyRunningError

    @property
    def crawl_id(self) -> str | None:
        """The running crawl's id: the built crawl's own, else the one it was started with."""
        if not self.running:
            return None
        built_id: str | None = getattr(self.crawl, "crawl_id", None)
        return built_id if built_id is not None else self.requested_crawl_id

    def start(self, template_name: str, build: CrawlFactory, crawl_id: str | None = None) -> None:
        """Start a crawl built by `build`, which runs inside the crawl's task, so a crawl
        that cannot be built ends as a failed outcome like any other failure. `crawl_id`
        is the id `build` gives the crawl, when the caller chose it.

        Raises:
            CrawlAlreadyRunningError: If a crawl is running.
        """
        self.refuse_if_running()
        self.last_outcome = None
        self.stop_requested = False
        self.requested_crawl_id = crawl_id
        self.task = asyncio.create_task(self.run(template_name, build))

    async def run(self, template_name: str, build: CrawlFactory) -> None:
        """Build and run one crawl, then record how it ended. Never raises."""
        outcome = CrawlOutcome(template_name, "finished")
        try:
            self.crawl = build()
            await self.crawl.start()
            if self.stop_requested:
                outcome = CrawlOutcome(template_name, "stopped")
        except asyncio.CancelledError:
            outcome = CrawlOutcome(template_name, "stopped")
        except Exception as error:
            logger.exception("Crawler failed for template '%s'", template_name)
            outcome = failed_outcome(template_name, error)
        finally:
            crawl_id, board = crawl_identity(self.crawl)
            pages, run_mode = page_counts(self.crawl), getattr(self.crawl, "run_mode", None)
            self.crawl = None
            self.last_outcome = replace(
                outcome,
                crawl_id=crawl_id if crawl_id is not None else self.requested_crawl_id,
                board=board,
                pages=pages,
                run_mode=run_mode,
            )

    def running_crawl(self, crawl_id: str) -> Any:
        """The crawl `crawl_id`, to change something on it (Any: a `Crawler`, or a double).

        Raises:
            CrawlNotRunningError: If `crawl_id` is not the running crawl.
        """
        if self.crawl is None or self.crawl_id != crawl_id:
            raise CrawlNotRunningError(crawl_id)
        return self.crawl

    def begin_stop(self, crawl_id: str) -> None:
        """Start stopping the crawl `crawl_id` and return at once; `state()` says
        "stopping" until it has ended. A second request while it stops changes nothing.

        Raises:
            CrawlNotRunningError: If `crawl_id` is not the running crawl.
        """
        if self.crawl_id != crawl_id:
            raise CrawlNotRunningError(crawl_id)
        if self.stop_task is None or self.stop_task.done():
            self.stop_requested = True
            self.stop_task = asyncio.create_task(self.stop())

    async def stop(self) -> StopResult:
        """Ask the crawl to stop and wait for it; cancel it if it does not end in time."""
        task = self.task
        if task is None or task.done():
            return StopResult(stopped=False)
        self.stop_requested = True
        crawl = self.crawl
        if crawl is not None and await crawl.request_stop():
            drain_seconds = crawl.config.run.shutdown_grace + self.stop_drain_margin_seconds
            if await _ended_within(task, drain_seconds):
                return StopResult(stopped=True, graceful=True)
            logger.warning(
                "Crawl did not end within %.0fs of a stop request; cancelling", drain_seconds
            )
        task.cancel()
        if not await _ended_within(task, self.cancel_cleanup_seconds):
            logger.error(
                "Crawl is still running %.0fs after it was cancelled", self.cancel_cleanup_seconds
            )
        return StopResult(stopped=task.done(), graceful=False)
