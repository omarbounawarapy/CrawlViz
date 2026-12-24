import asyncio
import logging
import math
import re
import time
from dataclasses import dataclass
from urllib.parse import urlsplit

import aiohttp
from protego import Protego

from crawlviz.contracts import RobotsFacts
from crawlviz.events import Fetcher, NullStatusReporter, StatusReporter
from crawlviz.shared import FetchRejectedError

logger = logging.getLogger(__name__)

# RFC 9309: a robots.txt that answers 4xx does not exist, so everything is allowed;
# one that answers 5xx or cannot be reached means the site is off limits for now.
HTTP_CLIENT_ERROR_MIN = 400
HTTP_SERVER_ERROR_MIN = 500
# A failed read is not remembered for the whole crawl: the origin is asked again after
# this long, so one outage does not close a site until the crawl ends.
FAILED_READ_RETRY_SECONDS = 60.0
# A robots.txt asking for a longer Crawl-delay is obeyed up to this pace, so a hostile
# or mistaken file cannot stall the crawl.
MAX_CRAWL_DELAY_SECONDS = 60.0
FALLBACK_PRODUCT_TOKEN = "CrawlViz"
# The error type of a page refused here: the site's rule, or no rules to go by.
ROBOTS_DISALLOWED = "RobotsDisallowed"
ROBOTS_UNREADABLE = "RobotsUnreadable"

_PRODUCT_TOKEN = re.compile(r"[A-Za-z0-9_-]+")


def product_token(user_agent: str) -> str:
    """The name robots.txt groups address: the User-Agent's leading product,
    so ``CrawlViz/1.0 (+contact)`` is matched as ``CrawlViz``."""
    match = _PRODUCT_TOKEN.match(user_agent.strip())
    return match.group(0) if match else FALLBACK_PRODUCT_TOKEN


@dataclass(frozen=True)
class RobotsRefusal:
    """Why a page may not be fetched."""

    error_type: str
    message: str


class RobotsRefusedError(FetchRejectedError):
    """robots.txt keeps the crawler from an address."""

    def __init__(self, refusal: RobotsRefusal) -> None:
        super().__init__(refusal.message)
        self.refusal = refusal


DISALLOWED = RobotsRefusal(ROBOTS_DISALLOWED, "disallowed by robots.txt")
UNREADABLE = RobotsRefusal(
    ROBOTS_UNREADABLE, "the site's robots.txt could not be read, so its pages are not fetched"
)


@dataclass(frozen=True)
class RobotsRules:
    """What one origin's robots.txt says, or that it could not be read."""

    parser: Protego
    readable: bool = True

    @classmethod
    def from_text(cls, text: str) -> "RobotsRules":
        # A byte order mark would hide the first line, often the only User-agent one.
        return cls(Protego.parse(text.removeprefix("\ufeff")))


NO_RULES = RobotsRules.from_text("")
UNREADABLE_RULES = RobotsRules(Protego.parse(""), readable=False)


class RobotsPolicy:
    """robots.txt check, fetched once per origin through the crawl's own fetcher.

    A 4xx means the site has no robots.txt and everything is allowed. A 5xx or a
    fetch that fails (network error, timeout) fails closed: nothing on that origin
    is fetched until a later read succeeds. Concurrent workers asking about the
    same origin share one fetch.
    """

    def __init__(
        self,
        fetcher: Fetcher,
        user_agent: str,
        headers: dict[str, str] | None = None,
        ttl: float = 0.0,
        status_reporter: StatusReporter | None = None,
    ):
        self.fetcher = fetcher
        self.user_agent = user_agent
        self.token = product_token(user_agent)
        self.headers = headers or {}
        # ttl 0 keeps a parsed robots.txt for the whole crawl.
        self.ttl = ttl
        self._rules: dict[str, RobotsRules] = {}
        self._expires_at: dict[str, float | None] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._status = status_reporter or NullStatusReporter()
        # Hosts closed because their rules could not be read, and when each is asked again.
        self._closed_until: dict[str, float] = {}
        self._longest_delay = 0.0

    async def allowed(self, url: str) -> bool:
        return await self.refusal(url) is None

    async def refusal(self, url: str) -> RobotsRefusal | None:
        """Why this page may not be fetched, None when it may."""
        rules = await self._rules_for(url)
        if not rules.readable:
            return UNREADABLE
        return None if rules.parser.can_fetch(url, self.token) else DISALLOWED

    async def require_allowed(self, url: str) -> None:
        """Raise RobotsRefusedError when this address may not be fetched."""
        refusal = await self.refusal(url)
        if refusal is not None:
            raise RobotsRefusedError(refusal)

    async def crawl_delay(self, url: str) -> float | None:
        """Seconds the site asks between requests, capped; None when it names none."""
        return self._delay_in(await self._rules_for(url))

    def _delay_in(self, rules: RobotsRules) -> float | None:
        delay = rules.parser.crawl_delay(self.token)
        return None if delay is None else min(delay, MAX_CRAWL_DELAY_SECONDS)

    async def _rules_for(self, url: str) -> RobotsRules:
        parts = urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        rules = self._fresh(origin)
        if rules is not None:
            return rules
        # One lock per origin: workers that arrive while the file is being read
        # wait for it and then find the rules cached.
        async with self._locks.setdefault(origin, asyncio.Lock()):
            rules = self._fresh(origin)
            if rules is None:
                if not self._rules:
                    self._status.report("robots", "starting", "loading_rules")
                rules, retry_after = await self._load(origin)
                self._rules[origin] = rules
                self._expires_at[origin] = self._expiry(retry_after)
                self._report_read(origin, rules)
            return rules

    def _report_read(self, origin: str, rules: RobotsRules) -> None:
        """Tell the board that one more host was read. A host whose rules could not be read
        is closed, so the subsystem waits until the first of them is asked again."""
        if rules.readable:
            self._closed_until.pop(origin, None)
            self._longest_delay = max(self._longest_delay, self._delay_in(rules) or 0.0)
        else:
            self._closed_until[origin] = self._expires_at[origin] or math.inf
        facts = RobotsFacts(
            hosts_checked=len(self._rules) - len(self._closed_until),
            hosts_blocked=len(self._closed_until),
            crawl_delay_s=self._longest_delay or None,
        )
        if not self._closed_until:
            self._status.report("robots", "ready", None, facts)
            return
        next_read = min(self._closed_until.values()) - time.monotonic()
        retry_at = time.time() + max(0.0, next_read) if math.isfinite(next_read) else None
        self._status.report("robots", "waiting", "rules_unavailable", facts, retry_at=retry_at)

    def _fresh(self, origin: str) -> RobotsRules | None:
        rules = self._rules.get(origin)
        expires_at = self._expires_at.get(origin)
        if rules is None or (expires_at is not None and time.monotonic() >= expires_at):
            return None
        return rules

    def _expiry(self, retry_after: float | None) -> float | None:
        if retry_after is not None:
            return time.monotonic() + retry_after
        return time.monotonic() + self.ttl if self.ttl > 0 else None

    async def _load(self, origin: str) -> tuple[RobotsRules, float | None]:
        """The origin's rules, and how long until a failed read is retried (None: keep it)."""
        try:
            text = await self.fetcher.emit_request(
                {
                    "url": f"{origin}/robots.txt",
                    "headers": self.headers,
                    "data": "",
                    "method": "GET",
                }
            )
        except aiohttp.ClientResponseError as error:
            if HTTP_CLIENT_ERROR_MIN <= error.status < HTTP_SERVER_ERROR_MIN:
                return NO_RULES, None
            logger.warning(
                "robots.txt of %s answered %s; disallowing the origin", origin, error.status
            )
        except Exception:
            logger.warning(
                "robots.txt of %s could not be read; disallowing the origin", origin, exc_info=True
            )
        else:
            return RobotsRules.from_text(text or ""), None
        return UNREADABLE_RULES, FAILED_READ_RETRY_SECONDS
