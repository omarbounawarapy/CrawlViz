"""A key goes to the server it was meant for, wherever that server redirects."""

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import pytest
from aiohttp import web

from crawlviz.shared import NetworkClient

Handler = Callable[[web.Request], Awaitable[web.StreamResponse]]

HEADERS = {"Authorization": "Bearer secret", "X-Api-Key": "secret", "User-Agent": "crawler/1"}


@asynccontextmanager
async def server(handler: Handler) -> AsyncIterator[str]:
    app = web.Application()
    app.router.add_get("/{path:.*}", handler)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    yield f"http://127.0.0.1:{runner.addresses[0][1]}"
    await runner.cleanup()


@pytest.mark.parametrize(("elsewhere", "key_expected"), [(True, False), (False, True)])
def test_a_redirect_to_another_server_carries_no_key(elsewhere: bool, key_expected: bool) -> None:
    async def headers_after_redirect() -> dict[str, str]:
        seen: dict[str, str] = {}

        async def final(request: web.Request) -> web.Response:
            seen.update(request.headers)
            return web.Response(text="ok")

        async with server(final) as other:

            async def first(request: web.Request) -> web.Response:
                if request.path == "/end":
                    return await final(request)
                raise web.HTTPFound(f"{other}/end" if elsewhere else "/end")

            async with server(first) as origin:
                client = NetworkClient(allow_private_addresses=True)
                await client.emit_request({"url": f"{origin}/start", "headers": HEADERS})
                await client.close()
        return seen

    seen = asyncio.run(headers_after_redirect())
    assert seen["User-Agent"] == "crawler/1"
    assert ("Authorization" in seen, "X-Api-Key" in seen) == (key_expected, key_expected)
