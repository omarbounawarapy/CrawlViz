import logging
from typing import Any
from urllib.parse import urlsplit

from crawlviz.extract.link_context import TextWithLinks
from crawlviz.shared import Link, PageText, build_url, normalize_url, parse_html

logger = logging.getLogger(__name__)

MAX_CONTEXT_LEN = 100
# Links to anything else (mailto:, javascript:, ftp:) lead to no page.
PAGE_SCHEMES = ("http", "https")
# Whose text counts as a link's surroundings: the first of these that holds the link.
CONTEXT_ELEMENTS = ("li", "p", "td", "div")


class LinkExtractor:
    """Extracts candidate links plus their anchor text and surrounding
    context (report section 0.3.3's "signal d'ancrage textuel") from a
    page's HTML, using the domain's configured link_selector.
    """

    @staticmethod
    def extract_links(
        html_content: str | Any, node: Any, max_context_len: int | None = None
    ) -> list[Link]:
        limit = MAX_CONTEXT_LEN if max_context_len is None else max_context_len
        link_selector = node.get_link_selector()
        if isinstance(html_content, str):
            tree = parse_html(html_content)
        else:
            tree = html_content
        link_nodes = tree.xpath(link_selector)
        page_url = html_content.url if isinstance(html_content, PageText) else node.get_full_url()
        base_url = LinkExtractor._links_start_at(tree, page_url)
        # The filter drops links back to the page by the address the crawl knows it under. After
        # a redirect it also has another one, which only this method sees.
        landed_on = normalize_url(page_url)
        redirected = landed_on != normalize_url(node.get_full_url())
        texts: dict[Any, TextWithLinks] = {}  # links often share the element around them
        results = []
        for link_node in link_nodes:
            try:
                href = link_node.get("href", "").strip()
                if not href:
                    continue
                href = build_url(base_url, href)
                if urlsplit(href).scheme not in PAGE_SCHEMES:
                    continue
                if redirected and normalize_url(href) == landed_on:
                    continue
                anchor = LinkExtractor._anchor(link_node, href)
                context = LinkExtractor._context_element(link_node)
                context_text = ""
                if context is not None:
                    if context not in texts:
                        texts[context] = TextWithLinks(context)
                    context_text = texts[context].around(link_node, limit)
                link = Link(url=href, anchor=anchor, context=context_text)
                results.append(link)

            except Exception:
                logger.debug("Failed to extract one link from %s", node.get_url(), exc_info=True)
                continue

        logger.debug("Extracted %d links from %s", len(results), node.get_url())
        return LinkExtractor._one_link_per_page(results)

    @staticmethod
    def _anchor(link_node: Any, href: str) -> str:
        """The link's text or, for a picture or an icon, the words that describe it. The last
        part of the address stands in when there are none."""
        text = "".join(link_node.itertext()).strip()
        if text:
            return text
        for described in ("@aria-label", ".//img/@alt", "@title"):
            words = " ".join(link_node.xpath(described)).strip()
            if words:
                return words
        return href.rsplit("/", maxsplit=1)[-1].replace("-", " ")

    @staticmethod
    def _one_link_per_page(links: list[Link]) -> list[Link]:
        """One link to each address, in page order. Of several, the one with the longest anchor
        says most about where it leads; judging the others too would only cost LLM calls."""
        best: dict[str, Link] = {}
        for link in links:
            kept = best.setdefault(link.url, link)
            if len(link.anchor) > len(kept.anchor):
                best[link.url] = link
        return list(best.values())

    @staticmethod
    def _links_start_at(tree: Any, page_url: str) -> str:
        """The address relative links resolve against: the page's own, or its ``<base href>``."""
        declared = tree.xpath("//base/@href")
        return build_url(page_url, declared[0].strip()) if declared else page_url

    @staticmethod
    def _context_element(link_node: Any) -> Any | None:
        """The element whose text is the link's surroundings, or None when nothing holds it."""
        for tag in CONTEXT_ELEMENTS:
            found = next(link_node.iterancestors(tag), None)
            if found is not None:
                return found
        return None
