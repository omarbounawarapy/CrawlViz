"""The one place that masks secrets in text, URLs, error messages and log records.

Trace events, scoring failures, logs and benchmark job logs reach disk and the UI, so no
credential may be in them. The helpers cover the ways a secret travels:

- ``sanitize_url`` for a URL that is recorded as a field,
- ``safe_error_message`` for an exception that is recorded in place of ``str(exc)``,
- ``redact_text`` for free text that might hold a header, a key or a request dump,
- ``redact_bounded_text`` for free text that is also logged: cut to a limit, then masked,
- ``redact_secrets`` for a log record: registered secret values (``register_secrets``,
  called by the API key store and the session token) and credential-shaped text.

``str(aiohttp.ClientResponseError)`` carries the request URL, and its ``repr`` carries
the request headers, so an exception is described by its class and HTTP status only.

It lives in the shared kernel, so every layer can use it. `REDACTED` is the one
placeholder, shared with the run manifest (``crawlviz.runs.manifest_redaction``).
"""

import re
from collections.abc import Iterable, Mapping
from urllib.parse import parse_qsl, urlsplit, urlunsplit

REDACTED = "[redacted]"
# The longest text kept in a log line, job log or warning; a longer one is cut and marked.
MAX_BOUNDED_TEXT_CHARS = 4096
TEXT_CUT_MARK = " ...[cut]"

# Header, field and query names that hold a credential: the one rule every helper uses.
# A name is secret when it holds one of these words: ``authorization``, ``api_key``,
# ``secret``, ``password``, ``cookie``, ``token`` (but not the count ``tokens``, a
# ``tokenizer`` or a ``token_usage``), ``auth`` at the start of a word (``auth_code``,
# ``authkey``) or after a lowercase letter that ends a word (``basicAuth``, ``proxyauth``),
# ``oauth_`` (``oauth_verifier``) and ``key`` as a whole word. ``author``, ``authority``,
# ``oauth`` alone, ``monkey`` and ``keys`` are kept. The name is found by its core, and
# the text around the core is bounded, so a long word costs linear time (a ``[\w-]*``
# prefix tried from every position of a long word costs quadratic time).
MAX_NAME_AFFIX_CHARS = 64
_WORD_START = r"(?<![^\W_])"  # the start of the name, or just after ``-`` or ``_``
_TOKEN_THAT_IS_NOT_ONE = r"s(?![a-z0-9])|iz|[-_]?(?:usage|count|limit|budget|total)"
_SECRET_CORE = (
    r"(?:authorization|api[-_]?key|secret|passw(?:or)?d|cookie"
    rf"|token(?!{_TOKEN_THAT_IS_NOT_ONE})"
    rf"|{_WORD_START}auth(?!or)"  # auth_code, authkey, authentication
    r"|(?<=[a-np-z])auth(?![a-z0-9])"  # basicAuth, proxyauth; not oauth, not Unauthorized
    rf"|{_WORD_START}oauth(?=[-_])"  # oauth_verifier; oauth alone is a flag
    rf"|{_WORD_START}key(?![\w-])"
    r"|(?:amz|goog)-(?:signature|credential))"  # signed cloud URLs: X-Amz-Signature
)
_SECRET_NAME_PATTERN = re.compile(_SECRET_CORE, re.IGNORECASE)
_SECRET_NAME = rf"{_SECRET_CORE}[\w-]{{0,{MAX_NAME_AFFIX_CHARS}}}"

# ``name: value``, ``name=value``, ``'name': 'value'``, ``"name": "value"`` and the pair
# ``(b'name', b'value')`` that a header list prints. A quoted value may carry a ``b``
# prefix and spaces; a quote that never closes (a cut line) masks the rest of the word.
_NAMED_VALUE = re.compile(
    rf"(?P<name>{_SECRET_NAME})"
    r"(?P<separator>\\?[\"']?\s*[:=]\s*|\\?[\"']\s*,\s*)"
    r"(?:b?\\?(?P<quote>[\"']).*?(?P=quote)"
    r"|(?:Bearer|Basic|Token)\s+[^\s\"',&)>}]+"
    r"|b?[\"'][^\s\"',&)>}]*"
    r"|[^\s\"',&)>}]+)",
    re.IGNORECASE,
)
# ``Authorization: ...`` and ``Cookie: ...`` carry several credentials in one value
# (``Digest ... response="..."``, ``a=1; sid=...``), so the whole line is the value.
# A quoted name (``'Cookie': '...'``) is left to ``_NAMED_VALUE``.
_HEADER_LINE = re.compile(
    rf"(?P<name>(?:authorization|cookie)[\w-]{{0,{MAX_NAME_AFFIX_CHARS}}})"
    r"(?P<separator>[ \t]*:[ \t]*)[^\r\n]+",
    re.IGNORECASE,
)
# A scheme word alone is prose ("Basic tests passed"), so a bare value is masked only when
# it is long and token-shaped: letters and digits with a digit or one of ``._~+/=-`` in it.
# After a quote the word is the start of a header value, so its value is masked in any shape.
MIN_BEARER_VALUE_CHARS = 8
_BEARER = re.compile(
    r"\b(Bearer|Basic)\s+"
    rf"(?=[A-Za-z0-9._~+/=-]{{{MIN_BEARER_VALUE_CHARS},}})(?=[A-Za-z]*[\d._~+/=-])"
    r"[A-Za-z0-9._~+/=-]+",
    re.IGNORECASE,
)
_QUOTED_SCHEME_VALUE = re.compile(r"(?<=[\"'])(Bearer|Basic)\s+[^\s\"']+", re.IGNORECASE)
# Two levels of nested brackets cover ``URL('...')`` and ``<CIMultiDictProxy(...)>``.
_REQUEST_INFO = re.compile(r"RequestInfo\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)")
# A URL scheme is short and starts where a word starts.
MAX_SCHEME_CHARS = 32
_URL_USERINFO = re.compile(
    rf"(?P<scheme>(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]{{0,{MAX_SCHEME_CHARS - 1}}}://)"
    r"[^/\s@\"']+@"
)
# ``//user:pw@host`` written without a scheme (a protocol-relative URL).
_SCHEMELESS_USERINFO = re.compile(r"(?<![\w:/])//[^/\s@\"']+@")
# ``name=value`` in a query string: the value runs to ``&``, a quote or a space, commas
# included, so ``key=a,b`` is masked whole.
_QUERY_VALUE = re.compile(
    rf"(?P<name>{_SECRET_NAME})(?P<separator>=)(?![\"'])[^\s\"'&)>}}]+", re.IGNORECASE
)
# A pair inside a URL-encoded query (``%26key%3D...``): after ``%26`` or ``%3F`` the name
# cannot start at a word boundary, so it has its own, simpler name rule.
_ENCODED_NAMED_VALUE = re.compile(
    rf"(?P<lead>%(?:26|3[fF]))(?P<name>[\w-]{{0,{MAX_NAME_AFFIX_CHARS}}}?"
    r"(?:key|token|secret|passw(?:or)?d|auth\w*|signature))(?P<separator>%3[dD])[^&\s\"']+",
    re.IGNORECASE,
)
# Provider keys have known prefixes, so a bare one is masked even with no name before it.
MIN_PROVIDER_KEY_BODY_CHARS = 16
_PROVIDER_KEY = re.compile(
    r"(?<![\w-])(?:sk-(?:ant-|or-|proj-)?|gsk_|nvapi-|AIza)"
    rf"[A-Za-z0-9_-]{{{MIN_PROVIDER_KEY_BODY_CHARS},}}"
)


def is_secret_name(name: str) -> bool:
    """True when a header or field called `name` is likely to hold a credential."""
    return _SECRET_NAME_PATTERN.search(name) is not None


def url_carries_credentials(url: str) -> bool:
    """True when `url` has user info or a query value named like a credential."""
    try:
        parts = urlsplit(url)
        has_user_info = bool(parts.username or parts.password)
    except ValueError:
        return False
    query_names = (name for name, _ in parse_qsl(parts.query, keep_blank_values=True))
    return has_user_info or any(is_secret_name(name) for name in query_names)


def sanitize_url(url: str) -> str:
    """`url` without user info, query string or fragment; scheme, host, port and path stay."""
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        if ":" in host:
            host = f"[{host}]"
        netloc = f"{host}:{parts.port}" if parts.port else host
    except ValueError:
        return REDACTED
    return urlunsplit((parts.scheme, netloc, parts.path, "", ""))


def safe_error_message(exc: BaseException) -> str:
    """The exception class, plus the HTTP status when it has one. Never ``str(exc)``."""
    status = getattr(exc, "status", None)
    name = type(exc).__name__
    if isinstance(status, int):
        return f"{name} (HTTP {status})"
    return name


def describe_error(exc: BaseException) -> str:
    """An exception's message as a failure event may carry it: masked, capped, and the class
    name when the exception has no message. Traces, the debug log and the UI show it."""
    return redact_bounded_text(str(exc) or type(exc).__name__)


def redact_text(text: str) -> str:
    """`text` with credentials masked.

    Masks request dumps (``RequestInfo(...)``), ``Bearer`` and ``Basic`` tokens, the
    value after a header, field or query name that looks like a credential
    (``Authorization``, ``x-api-key``, ``access_key``, ``password``) and user info in URLs.
    A ``Cookie`` or ``Authorization`` header is masked to the end of its line.
    """
    text = _mask_known_values(text)
    text = _REQUEST_INFO.sub(f"RequestInfo({REDACTED})", text)
    text = _URL_USERINFO.sub(rf"\g<scheme>{REDACTED}@", text)
    text = _SCHEMELESS_USERINFO.sub(f"//{REDACTED}@", text)
    text = _HEADER_LINE.sub(rf"\g<name>\g<separator>{REDACTED}", text)
    text = _QUOTED_SCHEME_VALUE.sub(rf"\1 {REDACTED}", text)
    text = _BEARER.sub(rf"\1 {REDACTED}", text)
    text = _ENCODED_NAMED_VALUE.sub(rf"\g<lead>\g<name>\g<separator>{REDACTED}", text)
    text = _QUERY_VALUE.sub(rf"\g<name>\g<separator>{REDACTED}", text)
    return _NAMED_VALUE.sub(rf"\g<name>\g<separator>{REDACTED}", text)


def redact_bounded_text(
    text: str, *, max_chars: int = MAX_BOUNDED_TEXT_CHARS, was_cut: bool = False
) -> str:
    """`text` cut to `max_chars`, masked, and marked with ``TEXT_CUT_MARK`` when it was cut.

    The text is cut before it is masked, which bounds the cost of masking, and after it,
    because masking can lengthen it. `was_cut` says the caller already dropped the end.
    A secret split by the cut still has its name before it, so it is masked.
    """
    masked = redact_text(text[:max_chars])
    if was_cut or len(text) > max_chars or len(masked) > max_chars:
        return masked[:max_chars] + TEXT_CUT_MARK
    return masked


# ── log records: registered values and credential shapes ──

# A shorter value is more likely a common word or a number than a credential, and replacing
# it would damage ordinary log text.
MIN_SECRET_LENGTH = 8

_BEARER_TOKEN = re.compile(r"(?P<prefix>\bBearer\s+)[^\s\"',;]+", re.IGNORECASE)
# The name may carry a prefix ("X-Api-Key", "access_token"). The match starts only where a
# name starts and the prefix is bounded, so a long word costs linear time, not quadratic.
MAX_NAME_PREFIX_CHARS = 64
_CREDENTIAL_PAIR = re.compile(
    rf"(?P<prefix>(?<![\w-])[\w-]{{0,{MAX_NAME_PREFIX_CHARS}}}?"
    r"(?:api[-_]?key|key|token|secret|passw(?:or)?d|authorization)"
    r"[\"']?\s*[:=]\s*[\"']?)"
    rf"[^\s&\"',;]{{{MIN_SECRET_LENGTH},}}",
    re.IGNORECASE,
)

_registered_secrets: set[str] = set()


def register_secrets(values: Iterable[str]) -> None:
    """Replace every later occurrence of each value in log text. Short values are ignored."""
    _registered_secrets.update(value for value in values if len(value) >= MIN_SECRET_LENGTH)


def register_provider_keys(registry: Mapping[str, Iterable[str]]) -> None:
    """Register every key of a ``{provider: [key, ...]}`` registry (``KeyManager.registry``)."""
    register_secrets(key for keys in registry.values() for key in keys)


def clear_registered_secrets() -> None:
    """Forget every registered value; for tests, which must not leak secrets between cases."""
    _registered_secrets.clear()


def _mask_known_values(text: str) -> str:
    """`text` with every registered secret and every provider-shaped key replaced."""
    # Longest first, so a secret that contains another one is replaced whole.
    for secret in sorted(_registered_secrets, key=len, reverse=True):
        text = text.replace(secret, REDACTED)
    return _PROVIDER_KEY.sub(REDACTED, text)


def redact_secrets(text: str) -> str:
    """`text` with registered secret values and credential-shaped text replaced."""
    text = _mask_known_values(text)
    text = _BEARER_TOKEN.sub(rf"\g<prefix>{REDACTED}", text)
    return _CREDENTIAL_PAIR.sub(rf"\g<prefix>{REDACTED}", text)
