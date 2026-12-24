"""The shared kernel: code every other area may use and that imports no other area.

The `Link`, `Node` and `Domain` types the crawl graph is built from, atomic file writes and
JSON files, background task tracking, hashing, URL and HTML helpers, log redaction, the
trace context and trace events, structured logging, the async file writers, the frontier
queue, and the guarded HTTP client (plain and traced) with the errors it raises.
Other areas import from `crawlviz.shared`, never from a module inside it (ARCH-2).
"""

from .async_file_handler import AsyncFileHandler
from .atomic_write import atomic_open, write_text_atomic
from .background_tasks import BackgroundTasks
from .domain import Domain
from .errors import CrawlvizError, ErrorCode, ErrorParam
from .fetch_errors import (
    REJECTION_ERROR_NAMES,
    BlockedAddressError,
    FetchRejectedError,
    ResponseTooLargeError,
    TooManyRedirectsError,
    UnsupportedContentTypeError,
)
from .file_lock import file_lock
from .frontier_queue import FrontierQueue
from .git_revision import get_git_revision
from .hash_utils import hash_item
from .html_utils import (
    apply_selector,
    build_url,
    configure_url_normalization,
    document_text,
    is_absolute_url,
    is_relative_url,
    normalize_url,
    parse_html,
    read_page_head,
)
from .jsonio import load_json, save_json
from .link import Link
from .llm_trace_events import (
    LLM_PromptBuilt,
    LLM_RequestDispatched,
    LLM_RequestFailed,
    LLM_ResponseParsed,
    LLM_ResponseReceived,
)
from .log_writer import LogWriter
from .logging_setup import LOG_FORMAT_ENV_VAR, LOG_LEVEL_ENV_VAR, configure_logging, log_context
from .network_client import MAX_REDIRECTS, GetRequestStrategy, NetworkClient, PageText
from .network_trace_events import (
    NET_RequestCreated,
    NET_RequestDispatched,
    NET_RequestFailed,
    NET_ResponseReceived,
    NET_RetryAttempted,
)
from .node import Node
from .redaction import (
    MAX_BOUNDED_TEXT_CHARS,
    MIN_SECRET_LENGTH,
    REDACTED,
    TEXT_CUT_MARK,
    clear_registered_secrets,
    describe_error,
    is_secret_name,
    redact_bounded_text,
    redact_secrets,
    redact_text,
    register_provider_keys,
    register_secrets,
    safe_error_message,
    sanitize_url,
    url_carries_credentials,
)
from .settings_fields import ConfigSection, settings_field
from .trace_context import bind_node, get_trace, new_trace_id, set_trace
from .trace_emitter import EventEmitter, TraceEmitter
from .traced_network_client import TracedNetworkClient
from .url_guard import PublicAddressResolver, ensure_public_url, is_blocked_address

__all__ = [
    "LOG_FORMAT_ENV_VAR",
    "LOG_LEVEL_ENV_VAR",
    "MAX_BOUNDED_TEXT_CHARS",
    "MAX_REDIRECTS",
    "MIN_SECRET_LENGTH",
    "REDACTED",
    "REJECTION_ERROR_NAMES",
    "TEXT_CUT_MARK",
    "AsyncFileHandler",
    "BackgroundTasks",
    "BlockedAddressError",
    "ConfigSection",
    "CrawlvizError",
    "Domain",
    "ErrorCode",
    "ErrorParam",
    "EventEmitter",
    "FetchRejectedError",
    "FrontierQueue",
    "GetRequestStrategy",
    "LLM_PromptBuilt",
    "LLM_RequestDispatched",
    "LLM_RequestFailed",
    "LLM_ResponseParsed",
    "LLM_ResponseReceived",
    "Link",
    "LogWriter",
    "NET_RequestCreated",
    "NET_RequestDispatched",
    "NET_RequestFailed",
    "NET_ResponseReceived",
    "NET_RetryAttempted",
    "NetworkClient",
    "Node",
    "PageText",
    "PublicAddressResolver",
    "ResponseTooLargeError",
    "TooManyRedirectsError",
    "TraceEmitter",
    "TracedNetworkClient",
    "UnsupportedContentTypeError",
    "apply_selector",
    "atomic_open",
    "bind_node",
    "build_url",
    "clear_registered_secrets",
    "configure_logging",
    "configure_url_normalization",
    "describe_error",
    "document_text",
    "ensure_public_url",
    "file_lock",
    "get_git_revision",
    "get_trace",
    "hash_item",
    "is_absolute_url",
    "is_blocked_address",
    "is_relative_url",
    "is_secret_name",
    "load_json",
    "log_context",
    "new_trace_id",
    "normalize_url",
    "parse_html",
    "read_page_head",
    "redact_bounded_text",
    "redact_secrets",
    "redact_text",
    "register_provider_keys",
    "register_secrets",
    "safe_error_message",
    "sanitize_url",
    "save_json",
    "set_trace",
    "settings_field",
    "url_carries_credentials",
    "write_text_atomic",
]
