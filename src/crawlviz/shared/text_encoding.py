"""Which charset the bytes of a fetched page are in, asked in the order browsers do."""

import codecs
import re

DEFAULT_TEXT_ENCODING = "utf-8"
# Where a browser stops looking for a <meta> charset.
META_SEARCH_BYTES = 1024
BYTE_ORDER_MARKS = (
    (codecs.BOM_UTF8, "utf-8-sig"),
    (codecs.BOM_UTF16_LE, "utf-16"),
    (codecs.BOM_UTF16_BE, "utf-16"),
)
# Matches both <meta charset="x"> and <meta http-equiv=... content="text/html; charset=x">.
_META_CHARSET = re.compile(rb"<meta\s[^>]*?charset\s*=\s*[\"']?\s*([\w.:-]+)", re.IGNORECASE)
# Pages that say latin-1 or ASCII are read as windows-1252, a superset with curly quotes and €.
_READ_AS_WINDOWS_1252 = {"iso8859-1", "ascii"}


def _known(charset: str | None) -> str | None:
    """Python's name for a charset, None when it has none."""
    try:
        name = codecs.lookup(charset).name if charset else None
    except LookupError:
        return None
    return "cp1252" if name in _READ_AS_WINDOWS_1252 else name


def _declared_in_page(body: bytes) -> str | None:
    declared = _META_CHARSET.search(body[:META_SEARCH_BYTES])
    charset = _known(declared[1].decode("ascii", errors="replace")) if declared else None
    # The declaration was readable as ASCII, so the page is not UTF-16 or UTF-32.
    return None if charset and charset.startswith(("utf-16", "utf-32")) else charset


def decode_page(body: bytes, header_charset: str | None) -> str:
    """The page as text; bytes that do not fit the charset become replacement characters."""
    marked = next((name for mark, name in BYTE_ORDER_MARKS if body.startswith(mark)), None)
    charset = marked or _known(header_charset) or _declared_in_page(body) or DEFAULT_TEXT_ENCODING
    try:
        return body.decode(charset, errors="replace")
    except (LookupError, UnicodeError):  # a codec Python has that is not for text, like "hex"
        return body.decode(DEFAULT_TEXT_ENCODING, errors="replace")
