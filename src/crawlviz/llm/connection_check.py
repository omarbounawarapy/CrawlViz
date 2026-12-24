"""Asks a model one short question, to say before a crawl whether scoring can reach it."""

import logging
import time
from enum import StrEnum
from http import HTTPStatus

import aiohttp
from pydantic import BaseModel, ConfigDict

from .endpoints import KEYLESS_PROVIDERS
from .llm_context import LlmContext
from .llm_handler import LlmHandler
from .model_catalog import ModelCatalog, ModelListError, ModelListKeyError
from .provider_statuses import REJECTED_KEY_STATUSES, TOO_MANY_REQUESTS
from .types import LlmMissingKeyError, LlmTimeoutError

logger = logging.getLogger(__name__)

CHECK_PROMPT = 'Reply with this JSON object and nothing else: {"ready": true}'
MILLISECONDS_PER_SECOND = 1000


class ConnectionProblem(StrEnum):
    """What keeps a model from answering."""

    NO_SERVER = "no_server"
    NO_KEY = "no_key"
    KEY_REFUSED = "key_refused"
    MODEL_MISSING = "model_missing"
    WRONG_ADDRESS = "wrong_address"
    BUSY = "busy"
    REFUSED = "refused"
    TIMEOUT = "timeout"
    UNUSABLE_ANSWER = "unusable_answer"


class ConnectionReport(BaseModel):
    """Whether the model answered as scoring needs it to; `message` says what to do if not."""

    model_config = ConfigDict(extra="forbid")

    ok: bool
    problem: ConnectionProblem | None = None
    message: str
    latency_ms: float


class ConnectionCheck:
    """One provider and the address its requests go to.

    `llm` should not retry: a failure is reported, and the person decides to try again.
    """

    def __init__(self, llm: LlmHandler, provider: str, endpoint: str) -> None:
        self._llm = llm
        self._provider = provider
        self._endpoint = endpoint

    async def run(self, model: str) -> ConnectionReport:
        """Send one request of a few tokens. A failure is a report too, never raised."""
        started = time.monotonic()
        problem, message = await self._ask(model)
        return ConnectionReport(
            ok=problem is None,
            problem=problem,
            message=message,
            latency_ms=(time.monotonic() - started) * MILLISECONDS_PER_SECOND,
        )

    async def _ask(self, model: str) -> tuple[ConnectionProblem | None, str]:
        try:
            answer = await self._llm.send(LlmContext(self._provider, model, CHECK_PROMPT))
        except LlmMissingKeyError as error:
            return ConnectionProblem.NO_KEY, f"{error}."
        except LlmTimeoutError as error:
            return ConnectionProblem.TIMEOUT, (
                f"{error}. Try again, since a local model is slow the first time, or raise the LLM "
                "request timeout on the Configuration page."
            )
        except aiohttp.ClientResponseError as error:
            return await self._refused(model, error.status)
        except (aiohttp.ClientError, OSError):
            return self._no_server()
        except Exception as error:
            # The text can hold what the server sent; the type is enough to find the cause.
            logger.warning("the test of %s failed with %s", self._provider, type(error).__name__)
            return self._unusable(model)
        return (None, f"{model} answered.") if answer else self._unusable(model)

    async def _refused(self, model: str, status: int) -> tuple[ConnectionProblem, str]:
        if status in REJECTED_KEY_STATUSES:
            return ConnectionProblem.KEY_REFUSED, (
                f"{self._provider} refused the API key. Check the key on the Configuration page."
            )
        if status == TOO_MANY_REQUESTS:
            return ConnectionProblem.BUSY, (
                f"{self._provider} takes no more requests for now. Wait a while, then try again."
            )
        if status == HTTPStatus.NOT_FOUND:
            return await self._not_found(model)
        return ConnectionProblem.REFUSED, (
            f"{self._provider} answered with status {status}. Check the model's name."
        )

    async def _not_found(self, model: str) -> tuple[ConnectionProblem, str]:
        """A missing model and a wrong address both answer 404; the list of models tells which."""
        key = await self._llm.key_manager.next_key(self._provider)
        try:
            offered = await ModelCatalog().models(
                self._provider, self._endpoint, key, self._llm.client
            )
        except (ModelListError, ModelListKeyError):
            return ConnectionProblem.WRONG_ADDRESS, (
                f"A server answers at {self._endpoint}, but it takes no chat requests there. "
                "Correct the address under Providers on the Configuration page."
            )
        names = [offer.id for offer in offered]
        if self._provider not in KEYLESS_PROVIDERS:
            return ConnectionProblem.MODEL_MISSING, (
                f"{self._provider} has no model called {model}. Pick one from its list."
            )
        have = f"It has {', '.join(names)}." if names else "It has no model yet."
        return ConnectionProblem.MODEL_MISSING, (
            f"The local server has no model called {model}. {have} "
            f"With Ollama, get it with: ollama pull {model}"
        )

    def _no_server(self) -> tuple[ConnectionProblem, str]:
        start = (
            " Start it (for Ollama: ollama serve), or correct"
            if self._provider in KEYLESS_PROVIDERS
            else " Check the network, or correct"
        )
        return ConnectionProblem.NO_SERVER, (
            f"No server answers at {self._endpoint}.{start} the address under Providers on the "
            "Configuration page."
        )

    @staticmethod
    def _unusable(model: str) -> tuple[ConnectionProblem, str]:
        return ConnectionProblem.UNUSABLE_ANSWER, (
            f"{model} answered, but not with the JSON it was asked for, so its scores could not be "
            "read. Choose a larger model, or one made to follow instructions."
        )
