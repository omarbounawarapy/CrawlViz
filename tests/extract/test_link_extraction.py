"""Which addresses a page's links become, on the kinds of page real sites serve."""

import pytest

from crawlviz.extract import LinkExtractor
from crawlviz.shared import Domain, Link, Node, PageText

SITE = "https://site.test"
PAGE = f"{SITE}/catalogue/books/index.html"


def links_of(page: str, url: str = PAGE) -> list[Link]:
    node = Node(0, url=url, domain=Domain("site", SITE, "//a[@href]"))
    return LinkExtractor.extract_links(page, node, 100)


def link_urls(page: str, url: str = PAGE) -> list[str]:
    return [link.url for link in links_of(page, url)]


@pytest.mark.parametrize(
    ("href", "url"),
    [
        ("/top", f"{SITE}/top"),
        ("next.html", f"{SITE}/catalogue/books/next.html"),
        ("../music/a.html", f"{SITE}/catalogue/music/a.html"),
        ("?page=2", f"{SITE}/catalogue/books/index.html?page=2"),
        ("//cdn.test/a", "https://cdn.test/a"),
        ("https://other.test/a", "https://other.test/a"),
        ("next.html#part", f"{SITE}/catalogue/books/next.html"),
    ],
)
def test_a_link_is_resolved_against_the_page_it_is_on(href: str, url: str) -> None:
    assert link_urls(f'<p><a href="{href}">a link</a></p>') == [url]


def test_a_redirected_page_resolves_links_against_where_it_ended_up() -> None:
    page = PageText('<p><a href="intro.html">Intro</a></p>', url=f"{SITE}/docs/")
    assert link_urls(page, url=f"{SITE}/docs") == [f"{SITE}/docs/intro.html"]


@pytest.mark.parametrize(
    ("base", "url"),
    [("https://mirror.test/v2/", "https://mirror.test/v2/a"), ("/v3/", f"{SITE}/v3/a")],
)
def test_the_pages_own_base_address_wins(base: str, url: str) -> None:
    page = f'<html><head><base href="{base}"></head><body><a href="a">A</a></body></html>'
    assert link_urls(page) == [url]


@pytest.mark.parametrize(
    "href",
    [
        "mailto:a@site.test",
        "javascript:void(0)",
        "tel:123",
        "ftp://site.test/a",
        "data:text/html,a",
    ],
)
def test_a_link_that_is_not_a_web_page_is_left_out(href: str) -> None:
    assert link_urls(f'<p><a href="{href}">x</a> <a href="/a">a</a></p>') == [f"{SITE}/a"]


def test_a_redirected_page_does_not_link_to_itself() -> None:
    page = PageText('<p><a href="#top">Top</a> <a href="/docs/">Docs</a></p>', url=f"{SITE}/docs/")
    assert link_urls(page, url=f"{SITE}/old") == []


def test_one_malformed_address_does_not_lose_the_others() -> None:
    assert link_urls('<a href="http://[bad/">x</a> <a href="/a">a</a>') == [f"{SITE}/a"]


def test_an_xhtml_page_with_an_encoding_declaration_is_read() -> None:
    page = (
        '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml"><body><p><a href="/a">é</a></p></body></html>'
    )
    assert link_urls(page) == [f"{SITE}/a"]


@pytest.mark.parametrize(
    ("link", "anchor"),
    [
        ('<a href="/v"><img src="v.jpg" alt="Villa d\'Este"></a>', "Villa d'Este"),
        ('<a href="/v" aria-label="Villa"><svg></svg></a>', "Villa"),
        ('<a href="/v" title="Villa"><img src="v.jpg"></a>', "Villa"),
        ('<a href="/v" title="Open"><img src="v.jpg" alt="Villa"></a>', "Villa"),
        ('<a href="/v" title="more">Villa <img src="v.jpg" alt="photo"></a>', "Villa"),
        ('<a href="/villa-d-este"><img src="v.jpg" alt=""></a>', "villa d este"),
    ],
)
def test_a_link_without_text_is_named_by_what_describes_it(link: str, anchor: str) -> None:
    assert [found.anchor for found in links_of(link)] == [anchor]


def test_a_page_linked_twice_is_one_link_with_its_fullest_anchor() -> None:
    page = """<p><a href="/v">Villa</a> <a href="/w">W</a>
              <a href="/v#history">Villa d'Este</a> <a href="/v">more</a></p>"""
    assert [(link.url, link.anchor) for link in links_of(page)] == [
        ("https://site.test/v", "Villa d'Este"),
        ("https://site.test/w", "W"),
    ]
