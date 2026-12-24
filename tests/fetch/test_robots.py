import asyncio

import aiohttp
import pytest
from yarl import URL

from crawlviz.fetch import MAX_CRAWL_DELAY_SECONDS, RobotsPolicy, product_token
from crawlviz.fetch.robots import ROBOTS_DISALLOWED, ROBOTS_UNREADABLE, RobotsRefusal


class Site:
    def __init__(self, robots):
        self.robots = robots
        self.calls = []

    async def emit_request(self, params):
        self.calls.append(params["url"])
        await asyncio.sleep(0)
        if isinstance(self.robots, Exception):
            raise self.robots
        return self.robots


def status_error(status):
    info = aiohttp.RequestInfo(URL("http://x.test/robots.txt"), "GET", {}, URL("http://x.test"))
    return aiohttp.ClientResponseError(info, (), status=status)


def allowed(site, url, user_agent="CrawlViz/1.0"):
    return asyncio.run(RobotsPolicy(site, user_agent).allowed(url))


def test_disallowed_path_is_blocked():
    site = Site("User-agent: *\nDisallow: /private\n")
    assert not allowed(site, "http://x.test/private/a")
    assert allowed(site, "http://x.test/wiki/A")


def test_robots_fetched_once_per_origin():
    site = Site("User-agent: *\nDisallow: /p\n")
    policy = RobotsPolicy(site, "CrawlViz/1.0")

    async def run():
        await policy.allowed("http://x.test/a")
        await policy.allowed("http://x.test/b")

    asyncio.run(run())
    assert site.calls == ["http://x.test/robots.txt"]


def test_concurrent_workers_share_one_robots_fetch():
    site = Site("User-agent: *\nDisallow: /p\n")
    policy = RobotsPolicy(site, "CrawlViz/1.0")

    async def run():
        await asyncio.gather(*(policy.allowed(f"http://x.test/{i}") for i in range(8)))

    asyncio.run(run())
    assert site.calls == ["http://x.test/robots.txt"]


@pytest.mark.parametrize("status", [500, 502, 503])
def test_server_error_on_robots_disallows_everything(status):
    assert not allowed(Site(status_error(status)), "http://x.test/anything")


def test_unreachable_robots_disallows_everything():
    assert not allowed(Site(OSError("down")), "http://x.test/anything")


def test_timeout_on_robots_disallows_everything():
    assert not allowed(Site(TimeoutError()), "http://x.test/anything")


@pytest.mark.parametrize("status", [401, 403, 404, 410])
def test_missing_robots_allows_everything(status):
    assert allowed(Site(status_error(status)), "http://x.test/anything")


def refusal(robots) -> RobotsRefusal | None:
    return asyncio.run(RobotsPolicy(Site(robots), "CrawlViz/1.0").refusal("http://x.test/private"))


def test_a_refusal_says_whether_the_site_forbids_the_page_or_its_rules_could_not_be_read():
    assert refusal("User-agent: *\nDisallow: /private\n").error_type == ROBOTS_DISALLOWED
    for failure in (status_error(503), OSError("down"), TimeoutError()):
        unreadable = refusal(failure)
        assert unreadable.error_type == ROBOTS_UNREADABLE
        assert "could not be read" in unreadable.message
    assert refusal("User-agent: *\nDisallow: /other\n") is None


def test_failed_read_is_retried_later():
    policy = RobotsPolicy(Site(OSError("down")), "CrawlViz/1.0")

    async def run():
        first = await policy.allowed("http://x.test/a")
        policy._expires_at["http://x.test"] = 0.0  # the retry delay has passed
        policy.fetcher = Site("User-agent: *\nDisallow:\n")
        return first, await policy.allowed("http://x.test/a")

    assert asyncio.run(run()) == (False, True)


def test_crawl_delay_is_read_for_our_product_token():
    site = Site("User-agent: crawlviz\nCrawl-delay: 7\n\nUser-agent: *\nCrawl-delay: 1\n")
    policy = RobotsPolicy(site, "CrawlViz/1.0 (+https://example.org; ops@example.org)")
    assert asyncio.run(policy.crawl_delay("http://x.test/a")) == 7


def test_no_crawl_delay_gives_none():
    policy = RobotsPolicy(Site("User-agent: *\nDisallow: /p\n"), "CrawlViz/1.0")
    assert asyncio.run(policy.crawl_delay("http://x.test/a")) is None


def test_crawl_delay_is_capped():
    policy = RobotsPolicy(Site("User-agent: *\nCrawl-delay: 100000\n"), "CrawlViz/1.0")
    assert asyncio.run(policy.crawl_delay("http://x.test/a")) == MAX_CRAWL_DELAY_SECONDS


def test_rules_match_the_product_token_not_the_whole_user_agent():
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
def test_product_token(user_agent, token):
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
def test_rules_are_read_as_rfc_9309_says(robots, path, expected):
    assert allowed(Site(robots), f"http://x.test{path}") is expected


@pytest.mark.parametrize("robots", ["", "<html><body>Not found</body></html>", "Disallow: /p"])
def test_a_file_without_a_group_for_us_allows_everything(robots):
    assert allowed(Site(robots), "http://x.test/p")
