"""A redirect is a request like any other: the site it leads to is asked first."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from types import SimpleNamespace
from typing import Any

import pytest
from aiohttp import web

from crawlviz.events import PageFetchedEvent, RequestFailedEvent
from crawlviz.fetch import ROBOTS_DISALLOWED, ROBOTS_UNREADABLE, FetchConfig, FetchStage
from crawlviz.shared import NetworkClient

FORBIDS_PRIVATE = "User-agent: *\nDisallow: /private\n"


@asynccontextmanager
async def _site(
    robots: web.Response, redirect_to: str = ""
) -> AsyncIterator[tuple[str, list[str]]]:
    """A site whose /start redirects; yields its address and the paths it was asked for."""
    asked: list[str] = []

    async def answer(request: web.Request) -> web.StreamResponse:
        asked.append(request.path)
        if request.path == "/robots.txt":
            return web.Response(text=robots.text, status=robots.status)
        if request.path == "/start":
            raise web.HTTPFound(redirect_to)
        return web.Response(text="<p>page</p>", content_type="text/html")

    app = web.Application()
    app.router.add_get("/{path:.*}", answer)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 0).start()
    yield f"http://127.0.0.1:{runner.addresses[0][1]}", asked
    await runner.cleanup()


class _Broker:
    def __init__(self) -> None:
        self.events: list[Any] = []
        self.settled = asyncio.Event()

    async def emit(self, event: object) -> None:
        self.events.append(event)
        if isinstance(event, PageFetchedEvent | RequestFailedEvent):
            self.settled.set()


async def _fetch(url: str, *, respect_robots: bool = True) -> PageFetchedEvent | RequestFailedEvent:
    broker = _Broker()
    client = NetworkClient(allow_private_addresses=True)
    stage = FetchStage(
        broker,
        client,
        FetchConfig(min_delay=0, jitter_max=0, respect_robots=respect_robots),
        max_concurrency=1,
    )
    node = SimpleNamespace(
        get_id=lambda: 1,
        get_full_url=lambda: url,
        parent=None,
        link=None,
        get_priority=lambda: 0,
    )
    running = asyncio.create_task(stage.start())
    await asyncio.sleep(0)
    await stage.queue.put(node)
    await asyncio.wait_for(broker.settled.wait(), timeout=10)
    await stage.stop()
    await running
    await client.close()
    end = broker.events[-1]
    assert isinstance(end, PageFetchedEvent | RequestFailedEvent)
    return end


@pytest.mark.parametrize(
    ("robots", "error_type"),
    [
        (web.Response(text=FORBIDS_PRIVATE), ROBOTS_DISALLOWED),
        (web.Response(status=503), ROBOTS_UNREADABLE),
    ],
)
async def test_a_page_another_site_forbids_is_not_reached_by_a_redirect(
    robots: web.Response, error_type: str
) -> None:
    async with (
        _site(robots) as (other, asked),
        _site(web.Response(text=""), f"{other}/private/a") as (origin, _),
    ):
        end = await _fetch(f"{origin}/start")

    assert isinstance(end, RequestFailedEvent)
    assert end.error_type == error_type
    assert asked == ["/robots.txt"]


async def test_the_same_site_can_forbid_the_target_too() -> None:
    async with _site(web.Response(text=FORBIDS_PRIVATE), "/private/a") as (origin, asked):
        end = await _fetch(f"{origin}/start")

    assert isinstance(end, RequestFailedEvent)
    assert asked == ["/robots.txt", "/start"]


@pytest.mark.parametrize(("target", "respect_robots"), [("/open/a", True), ("/private/a", False)])
async def test_an_allowed_redirect_is_followed(target: str, respect_robots: bool) -> None:
    async with _site(web.Response(text=FORBIDS_PRIVATE), target) as (origin, asked):
        end = await _fetch(f"{origin}/start", respect_robots=respect_robots)

    assert isinstance(end, PageFetchedEvent)
    assert asked[-1] == target
