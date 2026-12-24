import pytest

from crawlviz.shared import Domain, Link, Node

SITE = Domain("x", "http://x", "//a/@href")


def test_seed_node_needs_a_url_and_a_domain() -> None:
    with pytest.raises(ValueError, match="seed node 0 needs a url and a domain"):
        Node(0, url="http://x/")


def test_child_node_needs_the_link_that_led_to_it() -> None:
    seed = Node(0, url="http://x/", domain=SITE)

    with pytest.raises(ValueError, match="node 1 has a parent but no link"):
        Node(1, parent=seed)


def test_child_node_takes_its_site_from_its_parent() -> None:
    seed = Node(0, url="http://x/", domain=SITE)
    child = Node(1, parent=seed, link=Link(url="/a", anchor="A", context=""))

    assert child.get_domain() is SITE
    assert child.get_depth() == 1
