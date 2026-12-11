"""Text helpers shared by the debug log formatters."""

from typing import Any
from urllib.parse import unquote

# Longest free-text value a debug line shows before it is cut.
PREVIEW_CHARS = 120
# Shorter cut for a URL, topic or seed shown beside other fields on the same line.
SHORT_PREVIEW_CHARS = 60
# Cut for a request URL, the main field of a network trace line.
REQUEST_URL_PREVIEW_CHARS = 80


def clean(url: str) -> str:
    """The URL with percent-escapes decoded, as a reader expects to see it."""
    return unquote(url)


def truncate(text: str, limit: int = PREVIEW_CHARS) -> str:
    return text[:limit] + "…" if len(text) > limit else text


def short_trace_id(event: Any) -> str:
    """First 8 chars of the event's trace_id, or "" if it has none."""
    return getattr(event, "trace_id", "")[:8]
