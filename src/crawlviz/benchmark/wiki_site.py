"""The offline Wikipedia as a web site a benchmark run can crawl.

``WikiSite`` offers what the runner asks of a ``FrozenGraph``: a start page, a topic, a label
for each page and a fetcher. Each link leads to the article itself, never to a redirect, so an
article has one address. A link to an article that is not there becomes plain text.
"""

import re
from collections.abc import Container, Mapping
from dataclasses import dataclass, field
from urllib.parse import unquote, urlsplit

import numpy as np

from crawlviz.benchmark.graph import ROBOTS_FILE, not_found
from crawlviz.benchmark.wiki_dump import NO_ARTICLE
from crawlviz.benchmark.wiki_graph import WikiGraph
from crawlviz.benchmark.wikitext import title_path

# The one form ``wikitext`` writes a link in.
_LINK = re.compile(r'<a href="/wiki/([^"]*)">(.*?)</a>', re.DOTALL)


@dataclass
class WikiSite:
    """One task on the offline Wikipedia: where to start and what to look for."""

    graph: WikiGraph
    start: int
    topic: str
    # The grade (1 or 2) of each relevant article; every other article is 0.
    labels: Mapping[int, int]
    # Topic words for the baseline that compares words.
    terms: list[str] = field(default_factory=list)
    # Articles this site does not have: links to them become plain text.
    closed: Container[int] = frozenset()
    # For each link of ``graph.targets``, whether it is still a link here; None is all of them.
    # A closed link becomes plain text, and the article it led to stays.
    is_open: np.ndarray | None = None

    @property
    def seed(self) -> str:
        return self.name(self.start)

    def name(self, article: int) -> str:
        """The article's address below the site's root, as a run records it."""
        return title_path(self.graph.title(article)).removeprefix("/")

    def article(self, name: str) -> int:
        """The article at an address, ``NO_ARTICLE`` when there is none."""
        found = self.graph.find_all([unquote(name.removeprefix("wiki/"))])[0]
        return NO_ARTICLE if found in self.closed else found

    def label(self, name: str) -> int:
        return self.labels.get(self.article(name), 0)

    def page(self, article: int) -> str:
        """The article as HTML, each link leading straight to an article of this site."""
        source = self.graph.html(article)
        shut = self._shut(article)
        targets = iter(self.graph.find_all([unquote(m[1]) for m in _LINK.finditer(source)]))

        def straight(link: re.Match[str]) -> str:
            target = next(targets)
            if target in (NO_ARTICLE, article) or target in self.closed or target in shut:
                return link[2]
            return f'<a href="{title_path(self.graph.title(target))}">{link[2]}</a>'

        return _LINK.sub(straight, source)

    def linked_from(self, name: str) -> list[str]:
        """The addresses the page at ``name`` links to on this site, each once."""
        article = self.article(name)
        out = set(self.graph.links(article).tolist()) - self._shut(article) - {article}
        return [self.name(target) for target in sorted(out) if target not in self.closed]

    def _shut(self, article: int) -> frozenset[int]:
        """Where the closed links of this article lead."""
        if self.is_open is None:
            return frozenset()
        start, end = self.graph.offsets[article : article + 2]
        return frozenset(self.graph.links(article)[~self.is_open[start:end]].tolist())

    def fetcher(self) -> "WikiFetcher":
        return WikiFetcher(self)


class WikiFetcher:
    """Satisfies the ``Fetcher`` protocol from the offline site."""

    def __init__(self, site: WikiSite) -> None:
        self.site = site
        self.fetched: list[str] = []
        self.absent_hits = 0  # requests for pages the site does not have

    async def emit_request(self, params: dict[str, str]) -> str:
        name = urlsplit(params["url"]).path.removeprefix("/")
        if name == ROBOTS_FILE:
            raise not_found(params["url"])
        article = self.site.article(name)
        if article == NO_ARTICLE:
            self.absent_hits += 1
            raise not_found(params["url"])
        self.fetched.append(name)
        return self.site.page(article)

    async def close(self) -> None:
        pass
