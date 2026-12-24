"""Fetching pages: the fetch and retry stages, robots.txt, per-host pacing and HTTP failures.

Other areas import from `crawlviz.fetch`, never from a module inside it (ARCH-2).
"""

from .fetch_stage import FetchStage, is_rate_limited
from .host_pacer import HostPacer, host_of
from .http_failure import (
    BACKOFF_STATUSES,
    MAX_RETRY_AFTER_SECONDS,
    is_permanent_failure,
    retry_after_seconds,
    status_of,
)
from .retry_stage import RetryStage
from .robots import (
    MAX_CRAWL_DELAY_SECONDS,
    ROBOTS_DISALLOWED,
    ROBOTS_UNREADABLE,
    RobotsPolicy,
    RobotsRefusedError,
    product_token,
)
from .settings import (
    DEFAULT_USER_AGENT,
    MAX_RESPONSE_BYTES,
    RESPECT_ROBOTS,
    USER_AGENT,
    FetchConfig,
    RetryConfig,
)

__all__ = [
    "BACKOFF_STATUSES",
    "DEFAULT_USER_AGENT",
    "MAX_CRAWL_DELAY_SECONDS",
    "MAX_RESPONSE_BYTES",
    "MAX_RETRY_AFTER_SECONDS",
    "RESPECT_ROBOTS",
    "ROBOTS_DISALLOWED",
    "ROBOTS_UNREADABLE",
    "USER_AGENT",
    "FetchConfig",
    "FetchStage",
    "HostPacer",
    "RetryConfig",
    "RetryStage",
    "RobotsPolicy",
    "RobotsRefusedError",
    "host_of",
    "is_permanent_failure",
    "is_rate_limited",
    "product_token",
    "retry_after_seconds",
    "status_of",
]
