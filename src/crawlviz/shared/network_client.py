import json
from abc import ABC, abstractmethod
from typing import Any

import aiohttp
from yarl import URL

from .fetch_errors import (
    FetchRejectedError,
    ResponseTooLargeError,
    TooManyRedirectsError,
    UnsupportedContentTypeError,
)
from .text_encoding import DEFAULT_TEXT_ENCODING, decode_page
from .url_guard import PublicAddressResolver, ensure_public_url

MAX_REDIRECTS = 5
DEFAULT_MAX_RESPONSE_BYTES = 5 * 1024 * 1024
READ_CHUNK_BYTES = 64 * 1024
JSON_CONTENT_TYPE = "application/json"
REDIRECT_STATUSES = (301, 302, 303, 307, 308)
# Headers that carry a key: sent to the server they were meant for and to no other.
CREDENTIAL_HEADERS = frozenset({"authorization", "x-api-key", "x-goog-api-key", "cookie"})


class PageText(str):
    """The body of a fetched page as text, and the address it came from.

    A redirect can end on another address than the one asked for, and that is the one the
    page's relative links start from.
    """

    url: str

    def __new__(cls, text: str, url: str) -> "PageText":
        page = super().__new__(cls, text)
        page.url = url
        return page


class RequestStrategy(ABC):
    """Executes one HTTP method against an aiohttp session.

    `check_addresses` is True when the client refuses non-public addresses
    (see `NetworkClient`); the strategy then checks every URL it is about to
    connect to.
    """

    def __init__(
        self, check_addresses: bool = False, max_response_bytes: int = DEFAULT_MAX_RESPONSE_BYTES
    ):
        self.check_addresses = check_addresses
        self.max_response_bytes = max_response_bytes

    @abstractmethod
    async def execute(self, session: aiohttp.ClientSession, params: dict[str, Any]) -> Any:
        pass

    async def _read_body(self, response: aiohttp.ClientResponse) -> bytearray:
        """The body, abandoned once it passes `max_response_bytes`. The count is of
        decompressed bytes, read chunk by chunk, so a small compressed bomb stops at the
        limit too."""
        if (response.content_length or 0) > self.max_response_bytes:
            raise ResponseTooLargeError(
                f"{response.url} announces {response.content_length} bytes, over the "
                f"limit of {self.max_response_bytes}; it was not read."
            )
        body = bytearray()
        async for chunk in response.content.iter_chunked(READ_CHUNK_BYTES):
            body += chunk
            if len(body) > self.max_response_bytes:
                raise ResponseTooLargeError(
                    f"{response.url} is over the limit of {self.max_response_bytes} bytes; "
                    "reading stopped."
                )
        return body


def _without_credentials(headers: dict[str, str] | None) -> dict[str, str]:
    return {k: v for k, v in (headers or {}).items() if k.lower() not in CREDENTIAL_HEADERS}


class GetRequestStrategy(RequestStrategy):
    async def execute(self, session: aiohttp.ClientSession, params: dict[str, Any]) -> Any:
        """GET `params["url"]`, following at most `MAX_REDIRECTS` redirects
        itself so each target is checked before it is connected to.

        `params["before_redirect"]`, when given, is awaited with each target's address
        first; what it raises ends the request.
        """
        before_redirect = params.get("before_redirect")
        url = params["url"]
        headers = params.get("headers")
        for _ in range(MAX_REDIRECTS + 1):
            if self.check_addresses:
                ensure_public_url(url)
            async with session.get(
                url=url,
                headers=headers,
                allow_redirects=False,
            ) as response:
                location = response.headers.get("Location")
                if response.status not in REDIRECT_STATUSES or not location:
                    response.raise_for_status()
                    return await self._read_text(response, params.get("content_types"))
                target = response.url.join(URL(location))
                if target.origin() != response.url.origin():
                    headers = _without_credentials(headers)
                url = str(target)
            if before_redirect is not None:
                await before_redirect(url)
        raise TooManyRedirectsError(
            f"More than {MAX_REDIRECTS} redirects from {params['url']}; the page was not fetched."
        )

    async def _read_text(
        self, response: aiohttp.ClientResponse, content_types: tuple[str, ...] | None
    ) -> PageText:
        """The body as text, refused unread when its type is not in
        `content_types` (None accepts any), read within `max_response_bytes`."""
        if content_types is not None and response.content_type not in content_types:
            raise UnsupportedContentTypeError(
                f"{response.url} is {response.content_type!r}, not one of "
                f"{', '.join(content_types)}; it was not read."
            )
        body = bytes(await self._read_body(response))
        return PageText(decode_page(body, response.charset), url=str(response.url))


class PostRequestStrategy(RequestStrategy):
    async def execute(self, session: aiohttp.ClientSession, params: dict[str, Any]) -> Any:
        if self.check_addresses:
            ensure_public_url(params["url"])
        async with session.post(
            url=params["url"],
            headers=params.get("headers"),
            json=params.get("data"),
            # A redirect target cannot be checked ahead of the connect.
            allow_redirects=not self.check_addresses,
        ) as response:
            response.raise_for_status()
            return await self._read_json(response)

    # Any: the parsed JSON answer (a JSON boundary).
    async def _read_json(self, response: aiohttp.ClientResponse) -> Any:
        """The body parsed as JSON, read within `max_response_bytes`. A body that is not
        JSON is refused with aiohttp's own error, as ``response.json()`` would."""
        if response.content_type != JSON_CONTENT_TYPE:
            raise aiohttp.ContentTypeError(
                response.request_info,
                response.history,
                status=response.status,
                message=f"Expected {JSON_CONTENT_TYPE}, got {response.content_type!r}.",
                headers=response.headers,
            )
        body = await self._read_body(response)
        return json.loads(body.decode(response.charset or DEFAULT_TEXT_ENCODING))


class NetworkClient:
    """Lazily-connected HTTP client shared by every request the crawler makes.

    One aiohttp session is opened on first use and reused for the life of
    the crawl; call `close()` once the crawl finishes.

    Unless `allow_private_addresses` is set, the client only connects to
    public addresses (url_guard.py): a link on a crawled page
    must not reach loopback, the local network or a cloud metadata service.
    Operator-chosen servers, such as a local LLM endpoint, need the flag.

    A GET or POST reads at most `max_response_bytes` of body (after decompression). A GET
    with `params["content_types"]` only accepts those content types; a POST expects JSON.
    """

    def __init__(
        self,
        total_timeout: float = 30,
        connect_timeout: float = 10,
        allow_private_addresses: bool = False,
        max_response_bytes: int = DEFAULT_MAX_RESPONSE_BYTES,
    ):
        self.total_timeout = total_timeout
        self.connect_timeout = connect_timeout
        self.allow_private_addresses = allow_private_addresses
        self.session: aiohttp.ClientSession | None = None
        check_addresses = not allow_private_addresses
        self._strategies = {
            "GET": GetRequestStrategy(check_addresses, max_response_bytes),
            "POST": PostRequestStrategy(check_addresses, max_response_bytes),
        }

    async def emit_request(self, params: dict[str, Any]) -> Any:
        """Dispatch one request per `params["method"]` (default "GET").

        Raises:
            ValueError: If `params["method"]` has no registered strategy.
            BlockedAddressError: If the target, or a redirect target, is not a
                public address and `allow_private_addresses` is off.
        """
        if self.session is None:
            self.session = self._open_session()

        method = params.get("method", "GET").upper()
        strategy = self._strategies.get(method)
        if not strategy:
            raise ValueError(f"Unknown HTTP method: {method!r}")

        try:
            return await strategy.execute(self.session, params)
        except aiohttp.ClientConnectorError as error:
            # The resolver's refusal arrives wrapped as a connect failure.
            if isinstance(error.os_error, FetchRejectedError):
                raise error.os_error from error
            raise

    def _open_session(self) -> aiohttp.ClientSession:
        connector = (
            None
            if self.allow_private_addresses
            else aiohttp.TCPConnector(resolver=PublicAddressResolver())
        )
        return aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=self.total_timeout, connect=self.connect_timeout),
            connector=connector,
        )

    async def close(self) -> None:
        if self.session:
            await self.session.close()
            self.session = None
