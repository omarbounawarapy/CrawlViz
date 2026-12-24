"""The fetch settings: the fetch and retry sections and the defaults the fetch stage owns.

`crawlviz.config` composes the sections into `RuntimeConfig`.
"""

from pydantic import field_validator, model_validator

from crawlviz.fetch.user_agent import require_contact
from crawlviz.shared import ConfigSection, settings_field

# Identify the crawler honestly. The project page is the default contact; an operator
# crawling live sites should set their own (a web or email address, see
# src/crawlviz/fetch/user_agent.py).
DEFAULT_USER_AGENT = "CrawlViz/1.0 (+https://github.com/omarbounawarapy/crawlviz)"
# The User-Agent a crawl sends unless the settings name another.
USER_AGENT: str = DEFAULT_USER_AGENT
RESPECT_ROBOTS: bool = True
# Largest page body read, after decompression; a bigger response is refused.
MAX_RESPONSE_BYTES: int = 5 * 1024 * 1024


class FetchConfig(ConfigSection):
    """Page fetching: politeness, backoff, timeouts and request headers
    (fetch_stage.py, crawlviz.shared.network_client)."""

    min_delay: float = settings_field(
        1.0,
        "Minimum seconds between two requests (global, all workers).",
        "Fetch",
        unit="s",
        apply="live",
        ge=0.0,
        effect=(
            "The main politeness control: raising it slows every request the crawler makes, across"
            " all workers."
        ),
    )
    jitter_max: float = settings_field(
        0.2,
        "Random 0..N seconds added to every request delay.",
        "Fetch",
        unit="s",
        apply="live",
        ge=0.0,
        effect=(
            "Adds a random pause up to this length to each request, so requests do not arrive on a"
            " fixed beat."
        ),
    )
    backoff_start: float = settings_field(
        1.0,
        "First backoff delay after a 429 response.",
        "Fetch",
        unit="s",
        ge=0.0,
        effect=(
            "Sets how long the crawler waits after the first 429 (too many requests) response from"
            " a site."
        ),
    )
    backoff_max: float = settings_field(
        10.0,
        "Upper bound for the shared 429 backoff.",
        "Fetch",
        unit="s",
        apply="live",
        ge=0.0,
        effect="Caps how long the shared backoff can grow after repeated 429 responses.",
    )
    backoff_growth: float = settings_field(
        2.0,
        "Backoff multiplier on each further 429.",
        "Fetch",
        unit="",
        ge=1.0,
        effect="Each further 429 multiplies the backoff by this, so higher values back off faster.",
    )
    backoff_success_decay: float = settings_field(
        0.5,
        "Backoff multiplier after a successful fetch.",
        "Fetch",
        unit="",
        ge=0.0,
        le=1.0,
        effect=(
            "Each successful fetch multiplies the backoff by this; 1 keeps it unchanged, lower "
            "values restore speed faster."
        ),
    )
    backoff_failure_decay: float = settings_field(
        0.5,
        "Backoff multiplier after a non-429 failure.",
        "Fetch",
        unit="",
        ge=0.0,
        le=1.0,
        effect=(
            "A failure that is not a 429 multiplies the backoff by this; lower values let a "
            "struggling site recover speed faster."
        ),
    )
    http_total_timeout: float = settings_field(
        30.0,
        "Whole-request timeout for page fetches, and for LLM calls without a timeout of their own.",
        "Fetch",
        unit="s",
        gt=0.0,
        effect=(
            "A page that takes longer than this counts as a failed request and is retried. It is "
            "also the limit of an LLM reply while the LLM request timeout is empty."
        ),
    )
    http_connect_timeout: float = settings_field(
        10.0,
        "Connection-establishment timeout.",
        "Fetch",
        unit="s",
        gt=0.0,
        effect=(
            "A host that does not accept the connection within this time counts as a failed "
            "request."
        ),
    )
    respect_robots: bool = settings_field(
        RESPECT_ROBOTS,
        "Honor robots.txt before fetching.",
        "Fetch",
        "toggle",
        effect=(
            "On: pages a site disallows in robots.txt are skipped. Off: they are fetched anyway."
        ),
    )
    robots_ttl_seconds: float = settings_field(
        0.0,
        "Seconds a parsed robots.txt is kept; 0 keeps it for the whole crawl.",
        "Fetch",
        unit="s",
        advanced=True,
        ge=0.0,
        effect="Longer keeps robots.txt rules longer before the file is fetched again.",
    )
    user_agent: str = settings_field(
        USER_AGENT,
        "User-Agent header sent with every request.",
        "Fetch",
        "text",
        effect=(
            "Sites read this name on every request, and some block agents they do not know; "
            "changing it changes how the crawler identifies itself."
        ),
    )
    accept: str = settings_field(
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
        "Accept header.",
        "Fetch",
        "text",
        advanced=True,
        effect=(
            "Tells servers which content types to send; a different list can change which version "
            "of a page comes back."
        ),
    )
    accept_encoding: str = settings_field(
        "gzip, deflate",
        "Accept-Encoding header.",
        "Fetch",
        "text",
        advanced=True,
        effect=(
            "Tells servers which compressions the crawler can read; removing one makes servers "
            "send pages uncompressed or with another method."
        ),
    )
    accept_language: str = settings_field(
        "",
        "Accept-Language header; empty omits it.",
        "Fetch",
        "text",
        advanced=True,
        effect=(
            "Asks sites for pages in this language when they offer several; empty lets each site "
            "choose."
        ),
    )
    extra_headers: dict[str, str] = settings_field(
        {},
        "Additional request headers; override the ones above on a name clash.",
        "Fetch",
        "headers",
        effect=(
            "Each header is sent on every request and replaces a default header of the same name."
        ),
    )

    max_response_bytes: int = settings_field(
        MAX_RESPONSE_BYTES,
        "Largest page body read, counted after decompression.",
        "Fetch",
        unit="bytes",
        advanced=True,
        gt=0,
        effect=(
            "A page or robots.txt larger than this is refused instead of read, which protects "
            "memory from huge or compressed-bomb responses."
        ),
    )
    allow_private_addresses: bool = settings_field(
        False,
        "Fetch pages from private, loopback and link-local addresses.",
        "Fetch",
        "toggle",
        advanced=True,
        effect=(
            "Off: links to this machine, your local network or a cloud metadata address are "
            "refused. On: they are fetched, which only a crawl of your own test site needs."
        ),
    )

    @field_validator("user_agent")
    @classmethod
    def _user_agent_names_a_contact(cls, value: str) -> str:
        return require_contact(value)

    @field_validator("extra_headers")
    @classmethod
    def _extra_headers_keep_the_user_agent(cls, value: dict[str, str]) -> dict[str, str]:
        if any(name.strip().lower() == "user-agent" for name in value):
            raise ValueError(
                "Extra headers cannot replace the User-Agent. "
                "Set it in the User-Agent field, with a contact."
            )
        return value

    @model_validator(mode="after")
    def _ordered(self) -> "FetchConfig":
        if self.backoff_start > self.backoff_max:
            raise ValueError(
                "The first backoff must not be longer than the backoff maximum "
                f"(now {self.backoff_start:g} s and {self.backoff_max:g} s)."
            )
        if self.http_connect_timeout > self.http_total_timeout:
            raise ValueError(
                "The connection timeout must not be longer than the whole-request timeout "
                f"(now {self.http_connect_timeout:g} s and {self.http_total_timeout:g} s)."
            )
        return self


class RetryConfig(ConfigSection):
    """Retry policy (retry_stage.py)."""

    max_request_retries: int = settings_field(
        3,
        "Requeues of a node after failed fetches.",
        "Retries",
        apply="live",
        unit="",
        ge=0,
        effect=(
            "A page that fails to fetch is requeued this many times before the crawler gives up on"
            " it. Each retry sends another request to the site, so a failing site gets more load."
        ),
    )
    max_scoring_retries: int = settings_field(
        3,
        "Reschedules of a node after failed scoring.",
        "Retries",
        apply="live",
        unit="",
        ge=0,
        effect=(
            "A page whose scoring fails is rescheduled this many times before the crawler gives up"
            " on it. Each reschedule sends the LLM call again, so it spends LLM calls and budget."
        ),
    )
    base_delay: float = settings_field(
        2.0,
        "First retry delay; grows by `growth` each attempt.",
        "Retries",
        unit="s",
        ge=0.0,
        effect=(
            "The wait before the first retry; later retries wait longer by the growth multiplier."
        ),
    )
    growth: float = settings_field(
        2.0,
        "Retry delay multiplier per attempt.",
        "Retries",
        unit="",
        ge=1.0,
        effect="Multiplies the retry wait on each attempt; 1 waits the same time every attempt.",
    )
    empty_score_demotion: float = settings_field(
        5,
        "Places a page later in the queue when its LLM result was empty.",
        "Retries",
        unit="",
        ge=0,
        effect=(
            "Lowers the page's place in the queue by this many priority points when its LLM result"
            " came back empty, so it is crawled later."
        ),
    )
    fetch_retry_demotion: float = settings_field(
        2,
        "Places a page later in the queue on each fetch retry.",
        "Retries",
        unit="",
        ge=0,
        effect=(
            "Lowers the page's place in the queue by this many priority points on every fetch "
            "retry, so failing pages are tried later."
        ),
    )
