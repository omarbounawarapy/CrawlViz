"""``/api/v2/llm``: try the model of a provider before a crawl depends on it."""

from http import HTTPStatus

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.config_support import get_paths
from crawlviz.api.keys import get_key_manager
from crawlviz.api.schemas import ErrorReply
from crawlviz.config import settings_store as store
from crawlviz.llm import (
    ConnectionCheck,
    ConnectionReport,
    LlmHandler,
    RequestTimeouts,
    RetryPolicy,
    default_llm_endpoints,
)
from crawlviz.offline import is_offline
from crawlviz.shared import CrawlvizError, ErrorCode, NetworkClient

MAX_MODEL_NAME_LENGTH = 200

router = APIRouter(prefix=f"{API_V2_PREFIX}/llm", tags=["llm"])


class ConnectionTestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model: str = Field(min_length=1, max_length=MAX_MODEL_NAME_LENGTH)


class UnknownProviderError(CrawlvizError):
    code = ErrorCode.PROVIDER_NOT_FOUND
    http_status = HTTPStatus.NOT_FOUND


class OfflineConnectionError(CrawlvizError):
    code = ErrorCode.OFFLINE
    http_status = HTTPStatus.CONFLICT


@router.post(
    "/providers/{provider}/test",
    response_model=ConnectionReport,
    operation_id="checkModelConnection",
    responses={
        HTTPStatus.NOT_FOUND: {"model": ErrorReply},
        HTTPStatus.CONFLICT: {"model": ErrorReply},
    },
)
async def check_model_connection(provider: str, body: ConnectionTestRequest) -> ConnectionReport:
    """Ask the model one short question at the saved address, with the stored key if any."""
    if provider not in LlmHandler.translators:
        raise UnknownProviderError(
            f"CrawlViz does not support the provider '{provider}'. Choose another one.",
            params={"provider": provider},
        )
    if is_offline():
        raise OfflineConnectionError("CrawlViz runs offline, so no model is asked.")
    config = store.load_runtime_config(get_paths().settings_file)
    endpoints = config.providers.endpoints
    timeouts = RequestTimeouts.from_settings(
        config.llm.request_timeout_seconds, config.fetch.http_total_timeout
    )
    # The operator chose this address, so it may be a server on their own network.
    client = NetworkClient(timeouts.longest, allow_private_addresses=True)
    llm = LlmHandler(get_key_manager(), client=client, endpoints=dict(endpoints), timeouts=timeouts)
    llm.retry_policy = RetryPolicy(max_retries=0)
    try:
        endpoint = endpoints.get(provider) or default_llm_endpoints()[provider]
        return await ConnectionCheck(llm, provider, endpoint).run(body.model)
    finally:
        await client.close()
