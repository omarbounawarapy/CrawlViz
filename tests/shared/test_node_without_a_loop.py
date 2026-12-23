"""A page of the crawl graph can be described where no event loop runs."""

import asyncio

from crawlviz.shared import Domain, Node


def test_a_node_can_be_built_after_an_event_loop_has_ended() -> None:
    asyncio.run(asyncio.sleep(0))
    node = Node(0, url="https://site.test/a", domain=Domain("site", "https://site.test", "//a"))
    assert node.get_url() == "https://site.test/a"
