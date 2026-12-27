import pytest

from crawlviz.shared import Link, normalize_url


def test_fragment_and_trailing_slash_map_to_one_url() -> None:
    assert normalize_url("/wiki/X") == normalize_url("/wiki/X#Y") == normalize_url("/wiki/X/")


def test_percent_encoding_is_canonical() -> None:
    assert normalize_url("/wiki/%c3%a9") == normalize_url("/wiki/é") == "/wiki/%C3%A9"
    assert normalize_url("/wiki/%41b") == "/wiki/Ab"


def test_root_and_query_survive() -> None:
    assert normalize_url("/") == "/"
    assert normalize_url("https://a.org/p/?q=1#f") == "https://a.org/p?q=1"


def test_link_stores_normalized_url() -> None:
    assert Link("/wiki/X#Y", "", "").url == "/wiki/X"


@pytest.mark.parametrize("base", ["https://A.org", "https://a.org:443", "https://a.org."])
def test_storage_knows_a_page_again_however_the_site_address_is_written(base: str) -> None:
    from crawlviz.storage import Storage

    storage = Storage()
    storage.add_links([Link("/wiki/Tunis", "", "")], base)

    assert storage.link_seen("/wiki/Tunis", base)
    assert storage.link_seen("https://a.org/wiki/Tunis", base)


def test_storage_treats_relative_and_absolute_links_as_one_page() -> None:
    from crawlviz.storage import Storage

    base = "https://fr.wikipedia.org"
    storage = Storage()
    storage.add_links([Link("https://fr.wikipedia.org/wiki/Tunis", "", "")], base)

    assert storage.link_seen("/wiki/Tunis", base)
    assert storage.link_seen("/wiki/Tunis#Histoire", base)
    assert not storage.link_seen("/wiki/Sfax", base)


@pytest.mark.parametrize(
    ("written", "page"),
    [
        ("http://Example.COM/A", "http://example.com/A"),
        ("http://example.com:80/a", "http://example.com/a"),
        ("https://example.com:443/a", "https://example.com/a"),
        ("https://example.com", "https://example.com/"),
        ("https://example.com?q=1", "https://example.com/?q=1"),
        ("https://example.com/a/../b/./c", "https://example.com/b/c"),
        ("https://example.com/../a", "https://example.com/a"),
    ],
)
def test_one_page_written_two_ways_is_one_page(written: str, page: str) -> None:
    """RFC 3986, section 6.2: these spellings always name the same page."""
    assert normalize_url(written) == page == normalize_url(page)


@pytest.mark.parametrize(
    ("written", "page"),
    [
        ("https://example.com./a", "https://example.com/a"),
        ("https://example.com.:443/a", "https://example.com/a"),
        ("https://example.com.:8443/a", "https://example.com:8443/a"),
        ("https://münchen.de/a", "https://xn--mnchen-3ya.de/a"),
        ("https://MÜNCHEN.de.:8443/a", "https://xn--mnchen-3ya.de:8443/a"),
        ("https://user@straße.de/a", "https://user@xn--strae-oqa.de/a"),
    ],
)
def test_one_host_written_two_ways_is_one_host(written: str, page: str) -> None:
    """A final dot and the letters of an international name lead to the same server."""
    assert normalize_url(written) == page == normalize_url(page)


@pytest.mark.parametrize(
    "url",
    [
        "https://é..com/a",  # not a valid host, left for the fetch to refuse
        "https://./a",
        "http://example.com:443/a",  # a port that is not the default of its scheme
        "https://example.com:8443/a",
        "https://User:Pass@example.com/a",
        "http://[2001:db8::1]:8080/a",
        "https://example.com/a//b",
        "https://example.com:port/a",  # not a valid URL, left for the fetch to refuse
        "mailto:A@b.c",
    ],
)
def test_what_makes_a_page_another_page_is_kept(url: str) -> None:
    assert normalize_url(url) == url
