"""A page fetch reads a bounded body, and only of a type the extraction can parse (SEC-2)."""

import gzip
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

import pytest
from aiohttp import web

from crawlviz.shared import NetworkClient, ResponseTooLargeError, UnsupportedContentTypeError

HTML_ONLY = ("text/html", "application/xhtml+xml")
LIMIT = 1000


@asynccontextmanager
async def serve(response_factory: Callable[[], web.Response]) -> AsyncIterator[str]:
    """A real HTTP server on 127.0.0.1 answering every GET and POST with `response_factory()`."""

    async def handler(request: web.Request) -> web.Response:
        return response_factory()

    app = web.Application()
    app.router.add_get("/{tail:.*}", handler)
    app.router.add_post("/{tail:.*}", handler)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 0).start()
    try:
        yield f"http://127.0.0.1:{runner.addresses[0][1]}/page"
    finally:
        await runner.cleanup()


async def fetch(
    url: str, content_types: tuple[str, ...] | None = HTML_ONLY, limit: int = LIMIT
) -> str:
    client = NetworkClient(allow_private_addresses=True, max_response_bytes=limit)
    try:
        body: str = await client.emit_request({"url": url, "content_types": content_types})
        return body
    finally:
        await client.close()


async def test_small_html_page_is_returned() -> None:
    async with serve(lambda: web.Response(text="<p>hi</p>", content_type="text/html")) as url:
        assert await fetch(url) == "<p>hi</p>"


async def test_declared_charset_is_used_and_bad_bytes_do_not_fail() -> None:
    body = "café".encode("latin-1") + b"\xff"
    async with serve(
        lambda: web.Response(body=body, headers={"Content-Type": "text/html; charset=latin-1"})
    ) as url:
        assert (await fetch(url)).startswith("café")


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        ('<meta charset="iso-8859-1"><p>été</p>'.encode("latin-1"), "text/html"),
        (
            "<META http-equiv=Content-Type content='text/html; charset=windows-1256'>"
            "<p>تونس</p>".encode("cp1256"),
            "text/html",
        ),
        # The header is asked before the page, and a byte order mark before both.
        ('<meta charset="utf-8"><p>été</p>'.encode("latin-1"), "text/html; charset=latin-1"),
        ("<p>été</p>".encode("utf-8-sig"), "text/html; charset=latin-1"),
        # Browsers read latin-1 as windows-1252, which has the euro sign and curly quotes.
        ('<meta charset="iso-8859-1"><p>5 €</p>'.encode("cp1252"), "text/html"),
        # A page that is read as ASCII up to here cannot be UTF-16, whatever it says.
        ('<meta charset="utf-16"><p>été</p>'.encode(), "text/html"),
        ('<meta charset="no-such-charset"><p>été</p>'.encode(), "text/html"),
        # Python knows these names, but they are not charsets of text.
        ('<meta charset="hex"><p>été</p>'.encode(), "text/html"),
        ('<meta charset="idna"><p>été</p>'.encode(), "text/html"),
        ("<p>été</p>".encode(), "text/html; charset=undefined"),
        ("<p>été</p>".encode(), "text/html"),
    ],
)
async def test_a_page_is_read_in_the_charset_it_declares(body: bytes, content_type: str) -> None:
    async with serve(
        lambda: web.Response(body=body, headers={"Content-Type": content_type})
    ) as url:
        text = await fetch(url)
    assert any(word in text for word in ("<p>été</p>", "<p>تونس</p>", "<p>5 €</p>"))
    assert not text.startswith("\ufeff")


async def test_oversized_body_is_refused() -> None:
    async with serve(lambda: web.Response(text="x" * (LIMIT * 3), content_type="text/html")) as url:
        with pytest.raises(ResponseTooLargeError):
            await fetch(url)


async def test_compressed_bomb_is_stopped_after_decompression() -> None:
    bomb = gzip.compress(b"a" * (50 * 1024 * 1024))
    assert len(bomb) < LIMIT * 100  # small on the wire, huge once decompressed
    async with serve(
        lambda: web.Response(
            body=bomb, headers={"Content-Type": "text/html", "Content-Encoding": "gzip"}
        )
    ) as url:
        with pytest.raises(ResponseTooLargeError):
            await fetch(url, limit=1024 * 1024)


async def test_non_html_content_is_refused_unread() -> None:
    async with serve(lambda: web.Response(body=b"%PDF-1.7", content_type="application/pdf")) as url:
        with pytest.raises(UnsupportedContentTypeError, match="application/pdf"):
            await fetch(url)


async def test_missing_content_type_is_refused_for_pages() -> None:
    async with serve(lambda: web.Response(body=b"<p>x</p>", headers={})) as url:
        with pytest.raises(UnsupportedContentTypeError):
            await fetch(url)


async def test_any_type_is_read_when_the_caller_names_none() -> None:
    # robots.txt is plain text: its fetch names no content types.
    async with serve(lambda: web.Response(text="User-agent: *", content_type="text/plain")) as url:
        assert await fetch(url, content_types=None) == "User-agent: *"


async def post(url: str, limit: int = LIMIT) -> object:
    client = NetworkClient(allow_private_addresses=True, max_response_bytes=limit)
    try:
        return await client.emit_request({"method": "POST", "url": url, "data": {"q": 1}})
    finally:
        await client.close()


async def test_a_small_json_answer_to_a_post_is_parsed() -> None:
    async with serve(lambda: web.json_response({"ok": True})) as url:
        assert await post(url) == {"ok": True}


async def test_an_oversized_answer_to_a_post_is_refused() -> None:
    # An LLM endpoint is chosen by the operator, but a broken or hostile one must not be able
    # to make the crawler hold an unbounded body in memory.
    async with serve(lambda: web.json_response({"text": "x" * (LIMIT * 3)})) as url:
        with pytest.raises(ResponseTooLargeError):
            await post(url)


async def test_a_page_knows_the_address_a_redirect_ended_on() -> None:
    async def redirect(request: web.Request) -> web.Response:
        raise web.HTTPMovedPermanently("/docs/")

    async def page(request: web.Request) -> web.Response:
        return web.Response(text="<p>hi</p>", content_type="text/html")

    app = web.Application()
    app.router.add_get("/docs", redirect)
    app.router.add_get("/docs/", page)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 0).start()
    site = f"http://127.0.0.1:{runner.addresses[0][1]}"
    client = NetworkClient(allow_private_addresses=True)
    try:
        body = await client.emit_request({"url": f"{site}/docs"})
        assert body == "<p>hi</p>"
        assert body.url == f"{site}/docs/"
    finally:
        await client.close()
        await runner.cleanup()
