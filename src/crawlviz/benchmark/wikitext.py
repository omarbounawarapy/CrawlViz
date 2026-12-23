"""Turns the wikitext of one article into the plain HTML page the crawler reads.

Kept: prose, headings, list items, table cells and links between articles, in page order.
Dropped: templates (infoboxes, navigation boxes, banners), references, files and markup.
Navigation boxes would link every page of a subject to every other, so without them a link
is one an author wrote into the article.
"""

import html
import re
from dataclasses import dataclass
from urllib.parse import quote

_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_DROPPED_ELEMENT = re.compile(
    r"<(ref|gallery|math|timeline|score|syntaxhighlight|source|imagemap|graph)\b"
    r"(?:[^<>]*/>|[^<>]*>.*?</\1\s*>)",
    re.DOTALL | re.IGNORECASE,
)
_TAG = re.compile(r"</?[a-zA-Z][^<>]*>")
_BRACES = re.compile(r"(\{\{|\}\})")
_INNER_LINK = re.compile(r"\[\[([^\[\]]*)\]\]([^\W\d_]*)")
_WEB_LINK = re.compile(r"\[(?:https?:)?//[^\s\]]+\s*([^\]]*)\]")
_QUOTES = re.compile(r"'{2,}")
_HEADING = re.compile(r"^(={2,6})\s*(.+?)\s*\1\s*$")
_BEHAVIOUR_SWITCH = re.compile(r"__[A-Z]+__")
_CELL_ATTRIBUTES = re.compile(r"^[^|\[\]]*=[^|\[\]]*\|(?!\|)")
_LINK_MARK = re.compile("\x02(\\d+)\x03")
_LANGUAGE_PREFIX = re.compile(r"^[a-z]{2,3}(?:-[a-z-]+)?$")
_REDIRECT = re.compile(r"^\s*#\s*redirect(?:ion)?\s*:?\s*\[\[([^\[\]|]+)", re.IGNORECASE)
_DISAMBIGUATION = re.compile(
    r"\{\{\s*(?:homonymie|disambig|patronyme|toponymie|paronymie|sigle|prénom)[^{}]*\}\}",
    re.IGNORECASE,
)

CATEGORY_NAMESPACE = "catégorie"
# Prefixes of links that lead to no article of this wiki.
OTHER_NAMESPACES = frozenset(
    [
        "média",
        "media",
        "spécial",
        "special",
        "discussion",
        "utilisateur",
        "utilisatrice",
        "user",
        "wikipédia",
        "wikipedia",
        "wp",
        "projet",
        "project",
        "fichier",
        "file",
        "image",
        "mediawiki",
        "modèle",
        "template",
        "aide",
        "help",
        "portail",
        "portal",
        "module",
        "référence",
        "sujet",
        "timedtext",
        "wikt",
        "wiktionary",
        "wiktionnaire",
        "commons",
        "wikisource",
        "wikibooks",
        "wikiquote",
        "wikinews",
        "wikiversity",
        "wikispecies",
        "wikidata",
        "wikivoyage",
        "meta",
        "mw",
        "category",
    ]
)
# File captions hold links inside a link, which are read from the inside out.
MAX_LINK_NESTING = 4


@dataclass(frozen=True)
class Article:
    """One article: its page, and the titles its links and categories name."""

    html: str
    links: tuple[str, ...]
    categories: tuple[str, ...]
    is_disambiguation: bool


def normalize_title(title: str) -> str:
    """A title as the wiki stores it: spaces for underscores, first letter in upper case."""
    name = " ".join(html.unescape(title).split("#", 1)[0].replace("_", " ").split())
    return name[:1].upper() + name[1:]


def title_path(title: str) -> str:
    """The address of an article on the offline site."""
    return "/wiki/" + quote(title.replace(" ", "_"), safe="(),'!*:;@")


def redirect_target(wikitext: str) -> str | None:
    """The title a redirect page points to, or None for an article."""
    match = _REDIRECT.match(wikitext)
    return normalize_title(match.group(1)) if match else None


def _without_templates(text: str) -> str:
    kept: list[str] = []
    depth = 0
    for piece in _BRACES.split(text):
        if piece == "{{":
            depth += 1
        elif piece == "}}":
            depth = max(0, depth - 1)
        elif depth == 0:
            kept.append(piece)
    return "".join(kept)


def _plain(text: str) -> str:
    """Text with tags, bold and italic marks and character references resolved."""
    return html.unescape(_QUOTES.sub("", _TAG.sub("", text)))


class _Links:
    """Swaps links for marks, so the markup around them can be stripped first."""

    def __init__(self) -> None:
        self.found: list[tuple[str, str]] = []
        self.categories: list[str] = []

    def mark(self, match: re.Match[str]) -> str:
        target, _, label = match.group(1).partition("|")
        ending = match.group(2)
        prefix, colon, rest = target.strip().partition(":")
        space = prefix.strip().lower()
        if colon and space in (CATEGORY_NAMESPACE, "category"):
            self.categories.append(normalize_title(rest))
            return ending
        if colon and (
            not space or space in OTHER_NAMESPACES or _LANGUAGE_PREFIX.match(prefix.strip())
        ):
            return ending
        title = normalize_title(target)
        shown = _plain((label or target).strip()) + ending
        if not title:
            return shown
        self.found.append((title, _LINK_MARK.sub(lambda m: self.found[int(m.group(1))][1], shown)))
        return f"\x02{len(self.found) - 1}\x03"

    def write(self, text: str) -> str:
        """The escaped text with every mark replaced by its link."""

        def anchor(match: re.Match[str]) -> str:
            title, shown = self.found[int(match.group(1))]
            return f'<a href="{html.escape(title_path(title))}">{html.escape(shown)}</a>'

        return _LINK_MARK.sub(anchor, html.escape(text, quote=False))


def _table_cells(line: str) -> list[str]:
    if line.startswith(("{|", "|}", "|-")):
        return []
    cells = re.split(r"\|\||!!", line.lstrip("|!+"))
    return [_CELL_ATTRIBUTES.sub("", cell).strip() for cell in cells]


def _blocks(text: str) -> list[tuple[str, str]]:
    """(element name, text) for every line of the article that holds something."""
    blocks: list[tuple[str, str]] = []
    for raw_line in text.split("\n"):
        line = raw_line.strip()
        heading = _HEADING.match(line)
        if heading:
            blocks.append((f"h{len(heading.group(1))}", heading.group(2)))
        elif line.startswith(("|", "!", "{|")):
            blocks.extend(("li", cell) for cell in _table_cells(line) if cell)
        elif line.startswith(("*", "#", ":", ";")):
            blocks.append(("li", line.lstrip("*#:; ")))
        else:
            blocks.append(("p", line))
    return [(name, content) for name, content in blocks if content]


def parse_article(title: str, wikitext: str) -> Article:
    """The article as an HTML page, with the titles it links to in page order."""
    is_disambiguation = _DISAMBIGUATION.search(wikitext) is not None
    text = _DROPPED_ELEMENT.sub("", _COMMENT.sub("", wikitext))
    links = _Links()
    text = _without_templates(text)
    for _ in range(MAX_LINK_NESTING):
        text, replaced = _INNER_LINK.subn(links.mark, text)
        if not replaced:
            break
    text = _WEB_LINK.sub(r"\1", text)
    text = _BEHAVIOUR_SWITCH.sub("", _QUOTES.sub("", _TAG.sub("", text)))
    shown = [(name, html.unescape(content)) for name, content in _blocks(text)]
    body = "\n".join(f"<{name}>{links.write(content)}</{name}>" for name, content in shown)
    used = [int(m) for _, content in shown for m in _LINK_MARK.findall(content)]
    name = html.escape(title)
    page = (
        f'<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>{name}</title></head>'
        f"<body><h1>{name}</h1>\n{body}</body></html>"
    )
    return Article(
        page,
        tuple(links.found[i][0] for i in used),
        tuple(dict.fromkeys(links.categories)),
        is_disambiguation,
    )
