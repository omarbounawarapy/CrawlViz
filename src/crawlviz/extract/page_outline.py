"""A page's structure in a few thousand characters, for a reader that writes selectors.

Real pages run to hundreds of kilobytes, nearly all of it repeated rows, scripts and long text.
The outline keeps one line per element with what a selector can hold on to, shows the first few of
siblings that look alike and counts the rest.
"""

from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass

from lxml.html import HtmlElement

DROPPED_TAGS = frozenset(
    ("script", "style", "noscript", "svg", "iframe", "template", "link", "br", "hr", "path")
)
# Marks inside running text: they are left out unless an attribute names them.
INLINE_TAGS = frozenset(("b", "i", "em", "strong", "sup", "sub", "small", "u", "code", "span"))
NAMING_ATTRIBUTES = ("itemprop", "property", "name", "rel", "role", "datetime", "data-testid")
MAX_CLASSES = 3
MAX_ATTRIBUTE_CHARS = 40
MIN_TEXT_CHARS = 2


@dataclass(frozen=True)
class _Detail:
    """How much one outline shows: of siblings alike, of an element's text, and how deep."""

    alike: int
    text_chars: int
    depth: int


# Tried in turn until the outline fits.
DETAILS = (_Detail(2, 80, 40), _Detail(2, 40, 25), _Detail(1, 40, 25), _Detail(1, 25, 14))


def _clip(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else f"{text[:limit]}…"


def _label(element: HtmlElement) -> str:
    parts = [str(element.tag)]
    if element.get("id"):
        parts.append(f"#{_clip(element.get('id'), MAX_ATTRIBUTE_CHARS)}")
    parts += [f".{name}" for name in (element.get("class") or "").split()[:MAX_CLASSES]]
    parts += [
        f"[{name}={_clip(element.get(name), MAX_ATTRIBUTE_CHARS)}]"
        for name in NAMING_ATTRIBUTES
        if element.get(name)
    ]
    return "".join(parts)


def _kind(element: HtmlElement) -> str:
    """What makes two siblings look alike: the tag and classes, and a meta tag's name."""
    named = element.get("property") or element.get("name") or element.get("itemprop") or ""
    return ".".join([str(element.tag), *(element.get("class") or "").split()[:MAX_CLASSES], named])


def _is_shown(element: HtmlElement) -> bool:
    if not isinstance(element.tag, str) or element.tag in DROPPED_TAGS:
        return False
    if element.tag == "meta":
        return bool(element.get("content") and (element.get("name") or element.get("property")))
    is_named = any(element.get(name) for name in ("id", "class", *NAMING_ATTRIBUTES))
    return element.tag not in INLINE_TAGS or is_named


def _own_text(element: HtmlElement, detail: _Detail) -> str:
    if element.tag == "meta":
        text = element.get("content")
    elif element.tag in ("p", "a", "title") or not any(
        _is_shown(child) and child.tag not in INLINE_TAGS for child in element
    ):
        text = element.text_content()
    else:
        text = " ".join([element.text or "", *(child.tail or "" for child in element)])
    text = _clip(text, detail.text_chars)
    return f' "{text}"' if len(text) >= MIN_TEXT_CHARS else ""


def _lines(element: HtmlElement, detail: _Detail, depth: int) -> Iterator[str]:
    yield f"{' ' * depth}{_label(element)}{_own_text(element, detail)}"
    if element.tag == "p" or depth >= detail.depth:
        return
    seen: Counter[str] = Counter()
    for child in element:
        if not _is_shown(child):
            continue
        kind = _kind(child)
        seen[kind] += 1
        if seen[kind] <= detail.alike:
            yield from _lines(child, detail, depth + 1)
    for kind, count in seen.items():
        if count > detail.alike:
            yield f"{' ' * (depth + 1)}... {count - detail.alike} more {kind.rstrip('.')}"


def outline_page(tree: HtmlElement, max_chars: int) -> str:
    """The page as an indented outline of at most ``max_chars`` characters."""
    outline = ""
    for detail in DETAILS:
        outline = "\n".join(_lines(tree, detail, 0))
        if len(outline) <= max_chars:
            return outline
    return outline[:max_chars].rsplit("\n", 1)[0] + "\n... the rest of the page is left out"
