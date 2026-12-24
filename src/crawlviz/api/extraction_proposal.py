"""POST /blueprints/propose-extraction: fields for a site's pages, written by an LLM.

The sample pages are fetched as a crawl would fetch them: public addresses only, robots.txt
obeyed, the configured User-Agent and pause between requests.
"""

import asyncio
from http import HTTPStatus
from typing import Annotated, ClassVar

import aiohttp
from fastapi import APIRouter
from pydantic import BaseModel, Field

from crawlviz.api.config_support import get_paths
from crawlviz.api.keys import get_key_manager
from crawlviz.config import PROMPTS_DIR
from crawlviz.config import settings_store as store
from crawlviz.crawl import build_page_fetcher
from crawlviz.extract import ExtractionProposal, FieldProposer
from crawlviz.fetch import FetchConfig, RobotsPolicy, RobotsRefusedError
from crawlviz.llm import LlmCallError, LlmHandler, PromptRegistry, RequestTimeouts
from crawlviz.offline import is_offline
from crawlviz.shared import CrawlvizError, ErrorCode, FetchRejectedError, NetworkClient

router = APIRouter(tags=["blueprints"])

MAX_SAMPLE_PAGES = 3
MAX_URL_CHARS = 2048
MAX_WISH_CHARS = 500
MAX_NAME_CHARS = 200
PAGE_TYPES = ("text/html", "application/xhtml+xml")


class ProposalRequest(BaseModel):
    urls: list[Annotated[str, Field(pattern=r"^https?://", max_length=MAX_URL_CHARS)]] = Field(
        min_length=1, max_length=MAX_SAMPLE_PAGES
    )
    provider: str = Field(max_length=MAX_NAME_CHARS)
    model: str = Field(min_length=1, max_length=MAX_NAME_CHARS)
    wanted: str = Field(default="", max_length=MAX_WISH_CHARS)


class SamplePageError(CrawlvizError):
    code: ClassVar[ErrorCode] = ErrorCode.SAMPLE_PAGE_UNAVAILABLE
    http_status: ClassVar[HTTPStatus] = HTTPStatus.BAD_GATEWAY


class ProposalError(CrawlvizError):
    code: ClassVar[ErrorCode] = ErrorCode.PROPOSAL_FAILED
    http_status: ClassVar[HTTPStatus] = HTTPStatus.BAD_GATEWAY


async def _fetch_page(
    url: str, fetcher: NetworkClient, headers: dict[str, str], robots: RobotsPolicy | None
) -> str:
    try:
        if robots:
            await robots.require_allowed(url)
        page: str = await fetcher.emit_request(
            {
                "url": url,
                "headers": headers,
                "content_types": PAGE_TYPES,
                "before_redirect": robots.require_allowed if robots else None,
            }
        )
    except RobotsRefusedError as error:
        raise SamplePageError(
            f"The site's robots.txt does not let CrawlViz read {url}. Try another.",
            params={"url": url},
        ) from error
    except aiohttp.ClientResponseError as error:
        raise SamplePageError(
            f"{url} answered with status {error.status}. Check the address, or try another page.",
            params={"url": url, "status": error.status},
        ) from error
    except (aiohttp.ClientError, FetchRejectedError, TimeoutError, OSError) as error:
        raise SamplePageError(
            f"{url} could not be read as a web page. Check the address, or try another page.",
            params={"url": url},
        ) from error
    if not page.strip():
        raise SamplePageError(f"{url} is empty. Try another page.", params={"url": url})
    return page


async def fetch_sample_pages(urls: list[str], fetch: FetchConfig) -> dict[str, str]:
    """Each address with its page.

    Raises:
        SamplePageError: If robots.txt forbids a page, or it cannot be read.
    """
    headers = {"User-Agent": fetch.user_agent, "Accept": fetch.accept, **fetch.extra_headers}
    fetcher = build_page_fetcher(fetch)
    robots = RobotsPolicy(fetcher, fetch.user_agent, headers) if fetch.respect_robots else None
    pages: dict[str, str] = {}
    try:
        for url in dict.fromkeys(urls):
            if pages:
                asked_for = await robots.crawl_delay(url) if robots else None
                await asyncio.sleep(max(fetch.min_delay, asked_for or 0.0))
            pages[url] = await _fetch_page(url, fetcher, headers, robots)
    finally:
        await fetcher.close()
    return pages


@router.post("/blueprints/propose-extraction", operation_id="proposeExtraction")
async def propose_extraction(body: ProposalRequest) -> ExtractionProposal:
    """Read the sample pages and let the chosen model propose fields, each tried on them."""
    if is_offline():
        raise ProposalError("CrawlViz runs offline, so it cannot read pages or ask a model.")
    if body.provider not in LlmHandler.translators:
        raise ProposalError(
            f"CrawlViz does not support the provider '{body.provider}'. Choose another one.",
            params={"provider": body.provider},
        )
    config = store.load_runtime_config(get_paths().settings_file)
    pages = await fetch_sample_pages(body.urls, config.fetch)
    # The operator chose the provider's address, so it may be on their own network.
    timeouts = RequestTimeouts.from_settings(
        config.llm.request_timeout_seconds, config.fetch.http_total_timeout
    )
    client = NetworkClient(timeouts.longest, allow_private_addresses=True)
    llm = LlmHandler(
        get_key_manager(),
        client=client,
        max_tokens=config.llm.max_tokens,
        temperature=config.llm.temperature,
        endpoints=config.providers.endpoints,
        timeouts=timeouts,
    )
    proposer = FieldProposer(llm, PromptRegistry(PROMPTS_DIR), body.provider, body.model)
    try:
        return await proposer.propose(pages, body.wanted)
    except LlmCallError as error:  # its message names the provider, model and status only
        raise ProposalError(f"{error}.", params={"provider": body.provider}) from error
    except aiohttp.ClientError as error:
        status = getattr(error, "status", None)
        reason = f"answered with status {status}" if status else "could not be reached"
        raise ProposalError(
            f"{body.provider} {reason}. Check the model's name and the key, then try again.",
            params={"provider": body.provider, "status": status},
        ) from error
    finally:
        await client.close()
