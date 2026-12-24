"""The models each provider offers now, read from the provider itself.

The list's address follows from the provider's request URL, so a changed endpoint (a proxy, a
local server) is asked for its own models. Lists are kept for an hour.
"""

import json
import time
from collections.abc import Callable
from http import HTTPStatus
from typing import Any, ClassVar
from urllib.parse import urlsplit, urlunsplit

from pydantic import BaseModel

from crawlviz.shared import CrawlvizError, ErrorCode

from .endpoints import KEYLESS_PROVIDERS
from .llm_handler import RequestSender

CATALOG_AGE_SECONDS = 3600.0
TOKENS_PER_PRICE = 1_000_000
CHAT_PATHS = ("/chat/completions", "/messages")
ANTHROPIC_VERSION = "2023-06-01"
GEMINI_PREFIX = "models/"
GEMINI_CHAT_METHOD = "generateContent"
# Providers that show their list to anyone; the others need a stored key.
PUBLIC_LISTS = frozenset({"openrouter", "huggingface", "nvidia"}) | KEYLESS_PROVIDERS
# Parts of names in OpenAI-style lists that also hold models which answer no chat request.
NOT_CHAT = (
    *("embed", "whisper", "tts", "dall-e", "moderation", "transcribe", "realtime", "image"),
    *("audio", "sora", "rerank", "reward", "guard", "babbage", "davinci"),
)


class OfferedModel(BaseModel):
    """One model as the UI offers it. What a provider does not say is None."""

    id: str
    name: str | None = None
    context_tokens: int | None = None
    usd_per_million_input: float | None = None
    usd_per_million_output: float | None = None


class ModelListError(CrawlvizError):
    code: ClassVar[ErrorCode] = ErrorCode.MODEL_LIST_UNAVAILABLE
    http_status: ClassVar[HTTPStatus] = HTTPStatus.BAD_GATEWAY


class ModelListKeyError(CrawlvizError):
    code: ClassVar[ErrorCode] = ErrorCode.MODEL_LIST_NEEDS_KEY
    http_status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT


# Any: one entry of a provider's JSON answer (a JSON boundary).
Entry = dict[str, Any]


def _int(value: Any) -> int | None:
    return value if isinstance(value, int) and value > 0 else None


def _per_million(price: Any) -> float | None:
    """A price per token, given as text or number, for a million tokens."""
    try:
        amount = float(price)
    except (TypeError, ValueError):
        return None
    return round(amount * TOKENS_PER_PRICE, 6) if amount >= 0 else None


def _plain(entry: Entry) -> OfferedModel | None:
    if any(part in entry["id"].lower() for part in NOT_CHAT):
        return None
    return OfferedModel(id=entry["id"], context_tokens=_int(entry.get("context_window")))


def _open_router(entry: Entry) -> OfferedModel | None:
    if "text" not in (entry.get("architecture") or {}).get("output_modalities", ["text"]):
        return None
    price = entry.get("pricing") or {}
    return OfferedModel(
        id=entry["id"],
        name=entry.get("name"),
        context_tokens=_int(entry.get("context_length")),
        usd_per_million_input=_per_million(price.get("prompt")),
        usd_per_million_output=_per_million(price.get("completion")),
    )


def _hugging_face(entry: Entry) -> OfferedModel | None:
    hosts = [host for host in entry.get("providers") or [] if host.get("status") == "live"]
    if not hosts:
        return None
    return OfferedModel(
        id=entry["id"],
        context_tokens=max((_int(h.get("context_length")) or 0) for h in hosts) or None,
    )


def _anthropic(entry: Entry) -> OfferedModel | None:
    return OfferedModel(id=entry["id"], name=entry.get("display_name"))


def _gemini(entry: Entry) -> OfferedModel | None:
    if GEMINI_CHAT_METHOD not in entry.get("supportedGenerationMethods", []):
        return None
    return OfferedModel(
        id=entry["name"].removeprefix(GEMINI_PREFIX),
        name=entry.get("displayName"),
        context_tokens=_int(entry.get("inputTokenLimit")),
    )


_READERS: dict[str, Callable[[Entry], OfferedModel | None]] = {
    "openrouter": _open_router,
    "huggingface": _hugging_face,
    "anthropic": _anthropic,
    "gemini": _gemini,
}


def models_url(provider: str, endpoint: str) -> str:
    """Where a provider lists its models, given where it takes requests."""
    parts = urlsplit(endpoint)
    path = parts.path.rstrip("/")
    for ending in CHAT_PATHS:
        path = path.removesuffix(ending)
    path = path if path.endswith("/models") else f"{path}/models"
    query = {"gemini": "pageSize=1000", "anthropic": "limit=1000"}.get(provider, "")
    return urlunsplit((parts.scheme, parts.netloc, path, query, ""))


def _headers(provider: str, key: str | None) -> dict[str, str]:
    headers = {"Accept": "application/json"}
    if provider == "anthropic":
        headers["anthropic-version"] = ANTHROPIC_VERSION
    if key is None:
        return headers
    if provider == "anthropic":
        return {**headers, "x-api-key": key}
    if provider == "gemini":
        return {**headers, "x-goog-api-key": key}
    return {**headers, "Authorization": f"Bearer {key}"}


def read_models(provider: str, answer: Any) -> list[OfferedModel]:
    """The chat models in a provider's answer, by name. Entries of another shape are left out."""
    entries = answer.get("models" if provider == "gemini" else "data")
    read = _READERS.get(provider, _plain)
    id_field = "name" if provider == "gemini" else "id"
    models = {}
    for entry in entries:
        if isinstance(entry, dict) and isinstance(entry.get(id_field), str):
            model = read(entry)
            if model is not None:
                models[model.id] = model
    return sorted(models.values(), key=lambda model: model.id.lower())


class ModelCatalog:
    """Fetches each provider's list once an hour."""

    def __init__(self) -> None:
        self._lists: dict[str, tuple[float, list[OfferedModel]]] = {}

    async def models(
        self, provider: str, endpoint: str, key: str | None, client: RequestSender
    ) -> list[OfferedModel]:
        """The provider's chat models.

        Raises:
            ModelListKeyError: The provider only answers with a key, and none is stored.
            ModelListError: The provider refused, did not answer or answered something else.
        """
        if key is None and provider not in PUBLIC_LISTS:
            raise ModelListKeyError(
                f"{provider} only lists its models to an account. Add a key for it first.",
                params={"provider": provider},
            )
        url = models_url(provider, endpoint)
        fetched_at, known = self._lists.get(url, (0.0, []))
        lasting = provider not in KEYLESS_PROVIDERS  # a local model is there once it is pulled
        if lasting and known and time.monotonic() - fetched_at < CATALOG_AGE_SECONDS:
            return known
        try:
            text = await client.emit_request({"url": url, "headers": _headers(provider, key)})
            models = read_models(provider, json.loads(text))
        except Exception as error:
            # The cause can hold the address and headers, so only its status reaches the user.
            status = getattr(error, "status", None)
            reason = f"it answered with status {status}" if status else "it gave no usable answer"
            raise ModelListError(
                f"The models of {provider} could not be listed: {reason}. "
                "Type the model's name, or try again.",
                params={"provider": provider, "status": status},
            ) from error
        self._lists[url] = (time.monotonic(), models)
        return models
