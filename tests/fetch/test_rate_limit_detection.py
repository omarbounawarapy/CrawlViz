import aiohttp
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from crawlviz.fetch import is_rate_limited


def _err(status: int) -> aiohttp.ClientResponseError:
    info = aiohttp.RequestInfo(
        URL("http://x"), "GET", CIMultiDictProxy(CIMultiDict()), URL("http://x")
    )
    return aiohttp.ClientResponseError(info, (), status=status)


def test_429_status_is_rate_limited() -> None:
    assert is_rate_limited(_err(429))


def test_other_statuses_are_not() -> None:
    assert not is_rate_limited(_err(500))


def test_message_text_alone_is_not() -> None:
    assert not is_rate_limited(ValueError("page about HTTP 429 Too Many Requests"))
