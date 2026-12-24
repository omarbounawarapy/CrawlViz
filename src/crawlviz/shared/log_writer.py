import json
import logging
from datetime import datetime, timezone

from crawlviz.shared.async_file_handler import AsyncFileHandler


class LogWriter(AsyncFileHandler):
    """Session log writer: every line goes to the per-session log file on disk and, through
    ``logging``, to the console, so the log level and secret redaction hold there too.
    """

    async def create_log_file(self) -> None:
        await super().create_file()

    async def write_log(self, log: str) -> None:
        """One line as it is, to the file and the ``crawlviz.trace`` logger (console).

        stdout stays free for what a command prints as its result."""
        logging.getLogger("crawlviz.trace").info(log)
        await super().write_line(log + "\n")

    async def write_record(self, record: dict[str, object]) -> None:
        """One JSON object per line, UTC timestamp first, to the file and
        the ``crawlviz.crawl`` stdlib logger (console)."""
        stamped = {"ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"), **record}
        line = json.dumps(stamped, default=str)
        logging.getLogger("crawlviz.crawl").info(line)
        await super().write_line(line)
