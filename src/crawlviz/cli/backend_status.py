"""`crawlviz status`: ask a running backend what its crawl is doing."""

import json
import os
import urllib.error
import urllib.request
from typing import Any

from crawlviz.api.session_token import BEARER_PREFIX, TOKEN_ENV_VAR

DEFAULT_BACKEND_URL = "http://127.0.0.1:8000"
TIMEOUT_SECONDS = 10

JsonObject = dict[str, Any]  # Any: a JSON reply


class BackendUnavailableError(Exception):
    """No backend answered, or it did not answer as CrawlViz does."""


def fetch_status(backend_url: str) -> JsonObject:
    """The reply of ``GET /api/v2/status``.

    Raises:
        BackendUnavailableError: Saying what is wrong and what to do.
    """
    if not backend_url.startswith(("http://", "https://")):
        raise BackendUnavailableError(f"{backend_url} is not an http or https address.")
    base = backend_url.rstrip("/")
    try:
        token = os.environ.get(TOKEN_ENV_VAR) or _get(f"{base}/session")["token"]
        return _get(f"{base}/api/v2/status", token)
    except urllib.error.HTTPError as exc:
        raise BackendUnavailableError(
            f"The backend at {base} refused the request ({exc.code}). If it was started with "
            f"{TOKEN_ENV_VAR}, set the same value here."
        ) from exc
    except (OSError, ValueError, KeyError) as exc:
        raise BackendUnavailableError(
            f"No CrawlViz backend answers at {base}. Start it with crawlviz-api, or name "
            "another address with --url."
        ) from exc


def _get(url: str, token: str | None = None) -> JsonObject:
    headers = {"Content-Type": "application/json"}
    if token is not None:
        headers["Authorization"] = BEARER_PREFIX + token
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as reply:
        body: JsonObject = json.load(reply)
    return body
