"""The models an LLM provider offers now, for the fields that choose one."""

from http import HTTPStatus

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from crawlviz.api.config_support import get_paths
from crawlviz.api.keys import get_key_manager
from crawlviz.config import settings_store as store
from crawlviz.llm import (
    LlmHandler,
    ModelCatalog,
    ModelListError,
    OfferedModel,
    default_llm_endpoints,
)
from crawlviz.offline import is_offline
from crawlviz.shared import NetworkClient

router = APIRouter(tags=["config"])
catalog = ModelCatalog()


class ProviderModelsReply(BaseModel):
    provider: str
    models: list[OfferedModel]


@router.get("/config/providers/{provider}/models", operation_id="fetchProviderModels")
async def list_provider_models(provider: str) -> ProviderModelsReply:
    """The provider's chat models, asked for at most once an hour."""
    if provider not in LlmHandler.translators:
        raise HTTPException(HTTPStatus.NOT_FOUND, detail=f"Unknown provider '{provider}'")
    if is_offline():
        raise ModelListError(
            "CrawlViz runs offline, so no provider is asked for its models. Type any name.",
            params={"provider": provider},
        )
    endpoints = store.load_runtime_config(get_paths().settings_file).providers.endpoints
    endpoint = endpoints.get(provider) or default_llm_endpoints()[provider]
    key = await get_key_manager().next_key(provider)
    # The operator chose this address, so it may be a server on their own network.
    client = NetworkClient(allow_private_addresses=True)
    try:
        models = await catalog.models(provider, endpoint, key, client)
    finally:
        await client.close()
    return ProviderModelsReply(provider=provider, models=models)
