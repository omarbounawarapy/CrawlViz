"""A model on the operator's own machine, behind an OpenAI-compatible server."""

from typing import Any

from .endpoints import default_llm_endpoints
from .openai_translator import OpenAITranslator


class LocalTranslator(OpenAITranslator):
    """Ollama, LM Studio, vLLM and llama.cpp all take OpenAI's request shape."""

    @staticmethod
    def translate_request(context: Any) -> dict[str, Any]:  # Any: a legacy context, provider JSON
        request: dict[str, Any] = OpenAITranslator.translate_request(context)
        return {**request, "url": default_llm_endpoints()["local"]}
