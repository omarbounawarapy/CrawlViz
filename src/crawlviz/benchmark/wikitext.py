"""Turns the wikitext of one article into the plain HTML page the crawler reads.

Kept: prose, headings, list items, table cells and links between articles, in page order.
Dropped: templates (infoboxes, navigation boxes, banners), references, files and markup. The
templates that stand for words in a sentence (dates, centuries, quotations) become those words.
Navigation boxes would link every page of a subject to every other, so without them a link
is one an author wrote into the article.
"""

import html
import re
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import quote

_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_DROPPED_ELEMENT = re.compile(
    r"<(ref|gallery|math|timeline|score|syntaxhighlight|source|imagemap|graph)\b"
    r"(?:[^<>]*/>|[^<>]*>.*?</\1\s*>)",
    re.DOTALL | re.IGNORECASE,
)
_TAG = re.compile(r"</?[a-zA-Z][^<>]*>")
_BRACES = re.compile(r"\{\{|\}\}")
_INNER_TEMPLATE = re.compile(r"\{\{((?:(?!\{\{|\}\}).)*)\}\}", re.DOTALL)
_ARGUMENT_BREAK = re.compile(r"\|(?![^\[\]]*\]\])")
_NAMED_ARGUMENT = re.compile(r"^\s*([^\W\d][\w ]*?)\s*=\s*(.*)$", re.DOTALL)
_ORDINAL = re.compile(r"^(?:\d+|[ivxlc]+)(?:e|er|re)(?: siècle)?$")
_INNER_LINK = re.compile(r"\[\[((?:(?!\[\[|\]\]).)*)\]\]([^\W\d_]*)", re.DOTALL)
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
MAX_TEMPLATE_NESTING = 20
APOSTROPHE_AND_BOLD = 4
BOLD_AND_ITALIC = 5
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


# What a template shows, given its plain arguments and its named ones.
_Words = Callable[[list[str], dict[str, str]], str]


def _first(shown: list[str], named: dict[str, str]) -> str:
    return shown[0] if shown else ""


def _all(shown: list[str], named: dict[str, str]) -> str:
    return " ".join(shown)


def _first_as_link(shown: list[str], named: dict[str, str]) -> str:
    return f"[[{shown[0]}]]" if shown else ""


def _foreign_words(shown: list[str], named: dict[str, str]) -> str:
    """{{langue|en|big}}: the language code comes first."""
    return named.get("texte") or " ".join(shown[1:2])


def _untranslated_link(shown: list[str], named: dict[str, str]) -> str:
    """{{lien}}: the article exists only in another language, so its name is plain text."""
    return named.get("texte") or named.get("fr") or _first(shown, named)


def _number(shown: list[str], named: dict[str, str]) -> str:
    return f"n° {_first(shown, named)}"


def _century(ending: str, linked: bool) -> _Words:
    def words(shown: list[str], named: dict[str, str]) -> str:
        if not shown:
            return ""
        century = f"{shown[0]}e siècle{ending}"
        return f"[[{century}]]" if linked else century

    return words


def _fixed(words: str) -> _Words:
    return lambda shown, named: words


# Templates that stand for words in a sentence. Every other template shows nothing.
WORD_TEMPLATES: dict[str, _Words] = {
    **dict.fromkeys(
        (
            "citation",
            "citation étrangère",
            "nobr",
            "incise",
            "terme défini",
            "centrer",
            "japonais",
            "grec ancien",
            "page h'",
            "noble-",
            "souverain-",
            "exp",
        ),
        _first,
    ),
    **dict.fromkeys(("date", "date-", "date+", "unité", "nombre", "nb", "tmp"), _all),
    **dict.fromkeys(("noble", "souverain", "souverain2"), _first_as_link),
    **dict.fromkeys(("langue", "lang"), _foreign_words),
    **dict.fromkeys(("n°", "numéro"), _number),
    "lien": _untranslated_link,
    "s": _century("", linked=True),
    "s-": _century("", linked=False),
    "-s": _century(" av. J.-C.", linked=True),
    "-s-": _century(" av. J.-C.", linked=False),
    "'": _fixed("'"),
    "!": _fixed("|"),
    "etc.": _fixed("etc."),
    "av jc": _fixed("av. J.-C."),
    "co2": _fixed("CO2"),
}


def _template_words(match: re.Match[str]) -> str:
    """The words a template shows in a sentence; nothing for boxes, notes and banners."""
    raw_name, *arguments = _ARGUMENT_BREAK.split(match.group(1))
    name = raw_name.strip()
    named: dict[str, str] = {}
    shown: list[str] = []
    for argument in arguments:
        pair = _NAMED_ARGUMENT.match(argument)
        if pair:
            named[pair.group(1).lower()] = pair.group(2).strip()
        elif argument.strip():
            shown.append(argument.strip())
    if _ORDINAL.match(name.lower()):  # {{2e|étape}}, {{XIXe siècle}}
        return " ".join([name, *shown[:1]])
    words = WORD_TEMPLATES.get(name.lower())
    return words(shown, named) if words else ""


def _without_templates(text: str) -> str:
    for _ in range(MAX_TEMPLATE_NESTING):
        text, replaced = _INNER_TEMPLATE.subn(_template_words, text)
        if not replaced:
            break
    return _BRACES.sub("", text)


def _without_quotes(match: re.Match[str]) -> str:
    """Two, three or five marks are italic, bold or both; any other mark is an apostrophe."""
    count = len(match.group())
    if count == APOSTROPHE_AND_BOLD:
        return "'"
    return "'" * max(0, count - BOLD_AND_ITALIC)


def _plain(text: str) -> str:
    """Text with tags, bold and italic marks and character references resolved."""
    return html.unescape(_QUOTES.sub(_without_quotes, _TAG.sub("", text)))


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
    text = _BEHAVIOUR_SWITCH.sub("", _QUOTES.sub(_without_quotes, _TAG.sub("", text)))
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
