"""Masked API key management. Full keys are never returned."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from crawlviz.api import current_crawl
from crawlviz.api.config_support import get_paths
from crawlviz.api.schemas import AddKeyReply, MaskedKey, RemoveKeyReply
from crawlviz.llm import KeyManager, LlmHandler

router = APIRouter(tags=["config"])


def get_key_manager() -> KeyManager:
    return KeyManager.load_or_create(get_paths().keys_file)


def _reload_running_keys() -> None:
    """Make a key change visible to the crawl in progress."""
    crawler = current_crawl.controller.crawl
    manager = getattr(crawler, "key_manager", None)
    if manager is not None:
        manager.reload()


# The longest provider id is "openrouter"; real API keys are well under 200 characters.
MAX_PROVIDER_NAME_LENGTH = 32
MAX_API_KEY_LENGTH = 4096


class KeyBody(BaseModel):
    provider: str = Field(max_length=MAX_PROVIDER_NAME_LENGTH)
    key: str = Field(max_length=MAX_API_KEY_LENGTH)


@router.get("/keys")
def list_keys() -> dict[str, list[MaskedKey]]:
    """The saved keys of each provider, masked."""
    return {
        provider: [MaskedKey.model_validate(key) for key in keys]
        for provider, keys in get_key_manager().snapshot().items()
    }


@router.post("/keys")
def add_key(body: KeyBody) -> AddKeyReply:
    if body.provider not in LlmHandler.translators:
        raise HTTPException(status_code=422, detail=f"Unknown provider '{body.provider}'")
    try:
        key_id = get_key_manager().add_key(body.provider, body.key)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    _reload_running_keys()
    return AddKeyReply(id=key_id)


@router.delete("/keys/{provider}/{key_id}")
def delete_key(provider: str, key_id: str) -> RemoveKeyReply:
    if not get_key_manager().remove_key(provider, key_id):
        raise HTTPException(status_code=404, detail="Key not found")
    _reload_running_keys()
    return RemoveKeyReply(removed=key_id)
