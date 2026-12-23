import re
from typing import Any
from urllib.parse import quote, urldefrag, urljoin, urlparse, urlunparse

from lxml import etree, html

# An XHTML page may open with <?xml ... encoding="..."?>. lxml refuses such a declaration in
# text that is already decoded, so it is dropped before parsing.
_XML_DECLARATION = re.compile(r"^\s*<\?xml[^>]*\?>")


def parse_html(page: str) -> html.HtmlElement:
    """The element tree of a page."""
    return html.fromstring(_XML_DECLARATION.sub("", page.removeprefix("\ufeff"), count=1))


def apply_selector(context: Any, selector: str) -> list:
    """Run an XPath `selector` against `context` (HTML string or lxml element).

    Normalizes lxml's xpath() return shape -- a list, a single scalar
    (str/bool/int/float for expressions like ``count(...)``), or None --
    into a plain list every caller can iterate uniformly.
    """
    if isinstance(context, str):
        context = parse_html(context)

    result = context.xpath(selector)

    if result is None:
        return []

    if isinstance(result, (str, bool, int, float)):
        return [result]

    return list(result)


def build_url(base: str, path: str) -> str:
    return urljoin(base, path)


_UNRESERVED = frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
_PERCENT = re.compile(r"%([0-9A-Fa-f]{2})")


def _normalize_percent(text: str) -> str:
    """Decode escapes of unreserved characters, upper-case the rest, escape raw non-ASCII."""

    def fix(m: re.Match) -> str:
        char = chr(int(m.group(1), 16))
        return char if char in _UNRESERVED else "%" + m.group(1).upper()

    return quote(_PERCENT.sub(fix, text), safe="/:@!$&'()*+,;=~%?-._")


_strip_fragment = True
_strip_trailing_slash = True


def configure_url_normalization(
    strip_fragment: bool = True, strip_trailing_slash: bool = True
) -> None:
    """Set the identity rules of normalize_url for this process. The
    crawler calls it once per crawl; the defaults restore the built-in
    behaviour."""
    global _strip_fragment, _strip_trailing_slash
    _strip_fragment = strip_fragment
    _strip_trailing_slash = strip_trailing_slash


def normalize_url(url: str) -> str:
    """Canonical form of a (possibly relative) URL used as node identity.

    Drops the fragment, strips a trailing slash from the path (the root ``/``
    stays), and normalizes percent-encoding, so ``/wiki/X``, ``/wiki/X/`` and
    ``/wiki/X#Y`` are one page.
    """
    url = url.strip()
    if _strip_fragment:
        url, _ = urldefrag(url)
    parts = urlparse(url)
    path = _normalize_percent(parts.path)
    if _strip_trailing_slash and len(path) > 1 and path.endswith("/"):
        path = path.rstrip("/") or "/"
    return urlunparse(parts._replace(path=path, query=_normalize_percent(parts.query)))


def is_absolute_url(url: str) -> bool:
    parsed = urlparse(url)
    return bool(parsed.scheme and parsed.netloc)


def is_relative_url(url: str) -> bool:
    return not is_absolute_url(url)


def document_text(page: str) -> str:
    """Main text of an HTML page: the paragraph text, scripts and styles dropped.

    This is what scoring treats as a page's content (``parent.content`` holds the
    raw HTML on a node). ``NLPService.score_links`` applies it, and both the crawl
    and ``tools/nlp_eval.py`` score through that method, so the parent vector is
    built from the same text in both. Pages without paragraphs fall back to all
    visible text.
    """
    if not page or not page.strip():
        return ""
    try:
        tree = parse_html(page)
    except (ValueError, etree.ParserError):
        return ""
    for junk in tree.xpath("//script|//style|//noscript"):
        junk.drop_tree()
    paragraphs = tree.xpath("//p[normalize-space()]")
    parts = [" ".join(p.itertext()) for p in paragraphs] or [" ".join(tree.itertext())]
    return re.sub(r"\s+", " ", " ".join(parts)).strip()
