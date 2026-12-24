"""The live feed ends when it is told to, however early that is."""

import asyncio

from crawlviz.telemetry import CrawlStateSnapshot, UIWebSocketGateway

STOP_TIMEOUT_SECONDS = 5.0


async def test_a_stop_before_the_port_is_bound_still_ends_the_server() -> None:
    """The stop found no server and did nothing; the server then came up and ran on, so the
    crawl waited out its shutdown grace."""
    gateway = UIWebSocketGateway(CrawlStateSnapshot(), port=0, allowed_origins=[None])
    run = asyncio.create_task(gateway.start())
    await asyncio.sleep(0)

    await gateway.stop()

    await asyncio.wait_for(run, STOP_TIMEOUT_SECONDS)
