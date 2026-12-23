"""The text around a link: the sentence it stands in, or as much of it as fits."""

import re
from bisect import bisect_left, bisect_right
from functools import cached_property

from lxml import etree

# Elements that start on a line of their own, so their text does not run on from what is before.
_BLOCKS = frozenset(
    [
        *("address", "article", "aside", "blockquote", "br", "dd", "div", "dl", "dt", "footer"),
        *("figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li"),
        *("main", "nav", "ol", "p", "pre", "section", "table", "tbody", "td", "tfoot", "th"),
        *("thead", "tr", "ul"),
    ]
)
_NOT_SHOWN = frozenset(("script", "style", "noscript", "template"))
_SPACE = re.compile(r"\s+")
# Not after a single letter ("A. Einstein"), and not before a small one ("env. trois").
_SENTENCE_END = re.compile(r"(?<!\b\w)[.!?\u2026][\"'\u00bb\u201d)\]]*\s+(?![a-z\u00df-\u00ff])")


class TextWithLinks:
    """The text of an element, and where each link inside it stands in that text."""

    def __init__(self, element: etree._Element) -> None:
        self._pieces: list[str] = []
        self._length = 0
        self._ends_in_space = True
        self._places: dict[etree._Element, tuple[int, int]] = {}
        starts: dict[etree._Element, int] = {}
        for event, part in etree.iterwalk(element, events=("start", "end", "comment", "pi")):
            if event == "start":
                self._add(" " if part.tag in _BLOCKS else None)
                starts[part] = self._length
                self._add(None if part.tag in _NOT_SHOWN else part.text)
                continue
            if event == "end":
                self._places[part] = (starts.pop(part), self._length)
                self._add(" " if part.tag in _BLOCKS else None)
            if part is not element:
                self._add(part.tail)
        self.text = "".join(self._pieces)

    def _add(self, piece: str | None) -> None:
        if not piece:
            return
        piece = _SPACE.sub(" ", piece)
        if self._ends_in_space:
            piece = piece.removeprefix(" ")
        if piece:
            self._pieces.append(piece)
            self._length += len(piece)
            self._ends_in_space = piece.endswith(" ")

    @cached_property
    def _sentence_ends(self) -> tuple[list[int], list[int]]:
        """Where the closing mark of each sentence starts, and where the next sentence does."""
        marks = [mark.span() for mark in _SENTENCE_END.finditer(self.text)]
        return [start for start, _ in marks], [end for _, end in marks]

    def around(self, link: etree._Element, limit: int) -> str:
        """The sentence that holds ``link``, at most ``limit`` characters of it."""
        return self.around_span(*self._places[link], limit)

    def around_span(self, start: int, end: int, limit: int) -> str:
        """The sentence that holds the characters from ``start`` to ``end``.

        One longer than ``limit`` is cut to whole words, keeping about as much before the link
        as after it.
        """
        closing, opening = self._sentence_ends
        before = bisect_right(opening, start)
        after = bisect_left(closing, end)
        first = opening[before - 1] if before else 0
        last = opening[after] if after < len(opening) else len(self.text)
        if len(self.text[first:last].strip()) <= limit:
            return self.text[first:last].strip()
        return _cut_around(self.text[first:last], start - first, end - first, limit)


def _cut_around(sentence: str, start: int, end: int, limit: int) -> str:
    room = limit - (end - start)
    if room <= 0:
        return sentence[start:end][:limit].strip()
    left = max(0, min(start - room // 2, len(sentence) - limit))
    right = min(len(sentence), left + limit)
    if left > 0 and sentence[left - 1] != " ":
        left = sentence.find(" ", left, start) + 1 or start
    if right < len(sentence) and sentence[right] != " ":
        right = max(end, sentence.rfind(" ", end, right))
    return sentence[left:right].strip()
