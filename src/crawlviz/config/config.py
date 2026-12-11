"""Central configuration for the CrawlViz backend.

Everything here is a plain module-level constant so the rest of the
codebase can do ``from config import X`` without carrying a settings
object around. Filesystem roots are ``pathlib.Path`` instances; anything
that plausibly needs to differ between environments (currently just the
CORS origin) can be overridden with an environment variable.
"""

import os
from pathlib import Path

from crawlviz.llm import default_llm_endpoints

# =========================================================================
# PATHS
# =========================================================================
# The repository root: src/crawlviz/config/config.py is three folders below it.
BASE_DIR: Path = Path(__file__).resolve().parents[3]
EXPORT_DIR_NAME = "export"
ITEMS_DB_NAME = "items.db"
EXPORT_PATH: Path = BASE_DIR / EXPORT_DIR_NAME
ITEMS_DB_PATH: Path = BASE_DIR / ITEMS_DB_NAME
TEMPLATES_DIR: Path = BASE_DIR / "templates"

# =========================================================================
# GENERAL
# =========================================================================
DEBUG: bool = True

# API server CORS. A comma-separated CRAWLVIZ_CORS_ORIGINS overrides the
# Vite dev-server default, e.g. for deploying the frontend elsewhere.
CORS_ORIGINS: list[str] = os.environ.get("CRAWLVIZ_CORS_ORIGINS", "http://localhost:5173").split(
    ","
)
# Regex for additional allowed origins (Vite falls back to 5174, 5175... when
# 5173 is taken). Any local port by default. Set CRAWLVIZ_CORS_ORIGIN_REGEX to
# an empty string to allow only CRAWLVIZ_CORS_ORIGINS, e.g. for a deployment.
CORS_ORIGIN_REGEX: str | None = (
    os.environ.get("CRAWLVIZ_CORS_ORIGIN_REGEX", r"https?://(localhost|127\.0\.0\.1)(:\d+)?")
    or None
)

# Host names the API answers to. A request whose Host header names anything else is refused,
# which stops DNS rebinding (a page on evil.example resolving to 127.0.0.1 and reading the API
# as its own origin). CRAWLVIZ_ALLOWED_HOSTS adds comma-separated names, without ports, for a
# deployment behind a proxy.
LOCAL_HOST_NAMES: tuple[str, ...] = ("localhost", "127.0.0.1", "[::1]")
ALLOWED_HOSTS: tuple[str, ...] = (
    *LOCAL_HOST_NAMES,
    *(
        name.strip().lower()
        for name in os.environ.get("CRAWLVIZ_ALLOWED_HOSTS", "").split(",")
        if name.strip()
    ),
)

# =========================================================================
# SEMANTIC SPACE STORE
# =========================================================================
SPACE_STORE_DIR: str = ".space_store"

# Stop conditions a blueprint gets when it does not set its own: a crawl that ends on
# its own after a modest, bounded amount of work (ETH-1).
DEFAULT_MAX_NODES: int = 500
DEFAULT_MAX_DEPTH: int = 5
DEFAULT_MAX_DURATION_SECONDS: float = 3600.0

# =========================================================================
# LLM PROVIDERS
# =========================================================================
# Request URL per provider lives with the LLM adapters; re-exported for config users.
LLM_DEFAULT_ENDPOINTS: dict[str, str] = default_llm_endpoints()
