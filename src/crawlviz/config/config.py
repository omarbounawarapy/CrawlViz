"""Process-wide constants for the backend: file locations, the API server's allowed
origins and hosts, the semantic space store and the default stop conditions.

Settings a user can change live in the domain sections (`crawlviz/<domain>/settings.py`)
and `RuntimeConfig`. Values here that may differ per environment read an environment
variable.
"""

import os
from pathlib import Path

# =========================================================================
# PATHS
# =========================================================================
# The repository root: src/crawlviz/config/config.py is three folders below it.
BASE_DIR: Path = Path(__file__).resolve().parents[3]
# Everything CrawlViz writes: records, logs, saved spaces, settings, keys and blueprints.
# CRAWLVIZ_DATA_DIR moves it out of the repository, for example onto a container's volume.
DATA_DIR: Path = Path(os.environ.get("CRAWLVIZ_DATA_DIR") or BASE_DIR).resolve()
EXPORT_DIR_NAME = "export"
ITEMS_DB_NAME = "items.db"
TEMPLATES_DIR_NAME = "templates"
EXPORT_PATH: Path = DATA_DIR / EXPORT_DIR_NAME
ITEMS_DB_PATH: Path = DATA_DIR / ITEMS_DB_NAME
TEMPLATES_DIR: Path = DATA_DIR / TEMPLATES_DIR_NAME
BUNDLED_TEMPLATES_DIR: Path = BASE_DIR / TEMPLATES_DIR_NAME
PROMPTS_DIR: Path = BASE_DIR / "prompts"
UI_BUILD_DIR: Path = BASE_DIR / "crawler-ui" / "dist"

# =========================================================================
# API SERVER
# =========================================================================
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

# The interface the API and the live-graph WebSocket listen on, when it is not this machine's own
# loopback. A container needs 0.0.0.0, and then publishes both ports on 127.0.0.1 only: whoever
# reaches the API can read its session token.
LISTEN_HOST: str | None = os.environ.get("CRAWLVIZ_LISTEN_HOST") or None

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
