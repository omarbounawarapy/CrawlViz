import asyncio
from typing import Any

import aiohttp
import pytest
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from crawlviz.fetch import MAX_CRAWL_DELAY_SECONDS, RobotsPolicy, product_token
from crawlviz.fetch.robots import ROBOTS_DISALLOWED, ROBOTS_UNREADABLE, RobotsRefusal


class Site:
    def __init__(self, robots: str | Exception) -> None:
        self.robots = robots
        self.calls: list[str] = []

    async def emit_request(self, params: dict[str, Any]) -> str:
        self.calls.append(params["url"])
        await asyncio.sleep(0)
        if isinstance(self.robots, Exception):
            raise self.robots
        return self.robots

    async def close(self) -> None:
        pass


def status_error(status: int) -> aiohttp.ClientResponseError:
    info = aiohttp.RequestInfo(
        URL("http://x.test/robots.txt"),
        "GET",
        CIMultiDictProxy(CIMultiDict()),
        URL("http://x.test"),
    )
    return aiohttp.ClientResponseError(info, (), status=status)


def allowed(site: Site, url: str, user_agent: str = "CrawlViz/1.0") -> bool:
    return asyncio.run(RobotsPolicy(site, user_agent).allowed(url))


def test_disallowed_path_is_blocked() -> None:
    site = Site("User-agent: *\nDisallow: /private\n")
    assert not allowed(site, "http://x.test/private/a")
    assert allowed(site, "http://x.test/wiki/A")


def test_robots_fetched_once_per_origin() -> None:
    site = Site("User-agent: *\nDisallow: /p\n")
    policy = RobotsPolicy(site, "CrawlViz/1.0")

    async def run() -> None:
        await policy.allowed("http://x.test/a")
        await policy.allowed("http://x.test/b")

    asyncio.run(run())
    assert site.calls == ["http://x.test/robots.txt"]


def test_concurrent_workers_share_one_robots_fetch() -> None:
    site = Site("User-agent: *\nDisallow: /p\n")
    policy = RobotsPolicy(site, "CrawlViz/1.0")

    async def run() -> None:
        await asyncio.gather(*(policy.allowed(f"http://x.test/{i}") for i in range(8)))

    asyncio.run(run())
    assert site.calls == ["http://x.test/robots.txt"]


@pytest.mark.parametrize("status", [500, 502, 503])
def test_server_error_on_robots_disallows_everything(status: int) -> None:
    assert not allowed(Site(status_error(status)), "http://x.test/anything")


def test_unreachable_robots_disallows_everything() -> None:
    assert not allowed(Site(OSError("down")), "http://x.test/anything")


def test_timeout_on_robots_disallows_everything() -> None:
    assert not allowed(Site(TimeoutError()), "http://x.test/anything")


@pytest.mark.parametrize("status", [401, 403, 404, 410])
def test_missing_robots_allows_everything(status: int) -> None:
    assert allowed(Site(status_error(status)), "http://x.test/anything")


def refusal(robots: str | Exception) -> RobotsRefusal | None:
    return asyncio.run(RobotsPolicy(Site(robots), "CrawlViz/1.0").refusal("http://x.test/private"))


def test_a_refusal_says_whether_the_site_forbids_the_page_or_its_rules_could_not_be_read() -> None:
    forbidden = refusal("User-agent: *\nDisallow: /private\n")
    assert forbidden is not None and forbidden.error_type == ROBOTS_DISALLOWED
    for failure in (status_error(503), OSError("down"), TimeoutError()):
        unreadable = refusal(failure)
        assert unreadable is not None
        assert unreadable.error_type == ROBOTS_UNREADABLE
        assert "could not be read" in unreadable.message
    assert refusal("User-agent: *\nDisallow: /other\n") is None


def test_failed_read_is_retried_later() -> None:
    policy = RobotsPolicy(Site(OSError("down")), "CrawlViz/1.0")

    async def run() -> tuple[bool, bool]:
        first = await policy.allowed("http://x.test/a")
        policy._expires_at["http://x.test"] = 0.0  # the retry delay has passed
        policy.fetcher = Site("User-agent: *\nDisallow:\n")
        return first, await policy.allowed("http://x.test/a")

    assert asyncio.run(run()) == (False, True)


def test_crawl_delay_is_read_for_our_product_token() -> None:
    site = Site("User-agent: crawlviz\nCrawl-delay: 7\n\nUser-agent: *\nCrawl-delay: 1\n")
    policy = RobotsPolicy(site, "CrawlViz/1.0 (+https://example.org; ops@example.org)")
    assert asyncio.run(policy.crawl_delay("http://x.test/a")) == 7


def test_no_crawl_delay_gives_none() -> None:
    policy = RobotsPolicy(Site("User-agent: *\nDisallow: /p\n"), "CrawlViz/1.0")
    assert asyncio.run(policy.crawl_delay("http://x.test/a")) is None


def test_crawl_delay_is_capped() -> None:
    policy = RobotsPolicy(Site("User-agent: *\nCrawl-delay: 100000\n"), "CrawlViz/1.0")
    assert asyncio.run(policy.crawl_delay("http://x.test/a")) == MAX_CRAWL_DELAY_SECONDS


def test_rules_match_the_product_token_not_the_whole_user_agent() -> None:
    site = Site("User-agent: crawlviz\nDisallow: /secret\n")
    agent = "CrawlViz/2.0 (+https://example.org; ops@example.org)"
    assert not allowed(site, "http://x.test/secret", agent)


@pytest.mark.parametrize(
    ("user_agent", "token"),
    [
        ("CrawlViz/1.0 (+https://example.org)", "CrawlViz"),
        ("my-bot", "my-bot"),
        ("(weird)", "CrawlViz"),
    ],
)
def test_product_token(user_agent: str, token: str) -> None:
    assert product_token(user_agent) == token


@pytest.mark.parametrize(
    ("robots", "path", "expected"),
    [
        pytest.param("User-agent: *\nDisallow: /a\nAllow: /a/b", "/a/b", True, id="longest-allow"),
        pytest.param(
            "User-agent: *\nAllow: /\nDisallow: /private", "/private/x", False, id="longest-refusal"
        ),
        pytest.param("User-agent: *\nDisallow: /p\nAllow: /p", "/p", True, id="tie-allows"),
        pytest.param("User-agent: *\nDisallow: /*.pdf", "/doc/x.pdf", False, id="wildcard"),
        pytest.param("User-agent: *\nDisallow: /x$", "/xy", True, id="end-anchor-misses"),
        pytest.param("User-agent: *\nDisallow: /*.php$", "/i.php", False, id="end-anchor-hits"),
        pytest.param("User-agent: *\nDisallow: /*?session=", "/p?session=1", False, id="query"),
        pytest.param(
            "User-agent: CrawlViz\nDisallow: /a\n\nUser-agent: CrawlViz\nDisallow: /b",
            "/b",
            False,
            id="groups-of-one-agent-merge",
        ),
        pytest.param(
            "User-agent: *\nDisallow: /\n\nUser-agent: CrawlViz\nDisallow: /p",
            "/ok",
            True,
            id="own-group-beats-the-star",
        ),
        pytest.param("User-agent: *\n\nDisallow: /p", "/p", False, id="blank-line-in-a-group"),
        pytest.param("User-agent: *\nDisallow: /caf%C3%A9", "/café", False, id="percent-encoding"),
        pytest.param("\ufeffUser-agent: *\nDisallow: /p", "/p", False, id="byte-order-mark"),
    ],
)
def test_rules_are_read_as_rfc_9309_says(robots: str, path: str, expected: bool) -> None:
    assert allowed(Site(robots), f"http://x.test{path}") is expected


@pytest.mark.parametrize("robots", ["", "<html><body>Not found</body></html>", "Disallow: /p"])
def test_a_file_without_a_group_for_us_allows_everything(robots: str | Exception) -> None:
    assert allowed(Site(robots), "http://x.test/p")
