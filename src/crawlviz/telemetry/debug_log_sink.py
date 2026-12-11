import asyncio
import os
from datetime import datetime

from crawlviz.events import BasePipeline
from crawlviz.shared import LogWriter
from crawlviz.telemetry.debug_log_formatters import DEBUG_LINE_FORMATTERS


class DebugLogSink(BasePipeline):
    """Renders every business and trace event into a dense one-line
    ``[TAG] STATUS field=value ...`` log entry, written to a per-crawl
    debug file. This is the granular, high-volume counterpart to
    crawlviz.telemetry.crawl_log_sink's narrative crawl log; see
    crawlviz.shared.trace_emitter.TraceEmitter for how trace-event volume is
    controlled (TRACE_MODE).

    A no-op entirely when `enabled` is False, so it can be always-wired
    in Crawler without any cost in production.
    """

    def __init__(
        self,
        event_broker,
        crawl_id,
        enabled: bool = True,
        max_queue_size: int = 0,
        max_concurrency: int = 2,
        debug_root="debug",
    ):
        super().__init__(max_concurrency=max_concurrency)
        self.event_broker = event_broker
        self.enabled = enabled

        debug_dir = os.path.join(debug_root, crawl_id[: crawl_id.find("-")])
        os.makedirs(debug_dir, exist_ok=True)

        path = os.path.join(debug_dir, crawl_id)
        self.log_writer = LogWriter(path)

        self.queue: asyncio.Queue = asyncio.Queue(maxsize=max_queue_size)

        # The event types it records, in subscription order (event_types reads the keys).
        self.handlers = DEBUG_LINE_FORMATTERS

    # =========================================================
    # ENTRY
    # =========================================================
    async def put(self, event) -> None:
        if self.enabled:
            await self.queue.put(event)

    # =========================================================
    # START
    # =========================================================
    async def start(self) -> None:
        if not self.enabled:
            return

        await self.log_writer.create_log_file()
        await super().start()
        await self.log_writer.close_file()

    # =========================================================
    # PROCESS ONE QUEUED EVENT
    # =========================================================
    async def _process(self, event, worker_id: int) -> None:
        try:
            formatter = self.handlers.get(type(event))
            if formatter:
                await self.log_writer.write_log(f"{self._prefix(worker_id)} {formatter(event)}")

        except Exception as e:
            await self.log_writer.write_log(
                f"[DEBUG_ERROR] event={type(event).__name__} error={str(e)}"
            )

    # =========================================================
    # HELPERS
    # =========================================================
    def _prefix(self, w: int) -> str:
        now = datetime.now()
        t = now.strftime("%H:%M:%S") + f".{int(now.microsecond / 1000):03d}"
        return f"[{t}][DW{w}]"
