from typing import Any, ClassVar

from .endpoints import default_llm_endpoints
from .llm_context import LlmContext
from .reply_object import read_reply_object
from .token_usage import openai_usage


def _message_text(response: Any) -> Any:  # Any: provider JSON
    return response["choices"][0]["message"]["content"]


class OpenAITranslator:
    """Translates between an LLM context and the OpenAI Chat Completions format.

    Most providers speak this format, so theirs are subclasses that set `provider`, the key
    of the request URL in `endpoints.py`, and `label`, the name in log lines.
    """

    provider: ClassVar[str] = "openai"
    label: ClassVar[str] = "OpenAI"

    @classmethod
    def translate_request(cls, context: LlmContext) -> dict[str, Any]:  # Any: provider JSON
        model = context.get_model_information()
        return {
            "method": "POST",
            "url": default_llm_endpoints()[cls.provider],
            "headers": {
                "Authorization": f"Bearer {context.get_key()}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            "data": {
                "model": model,
                "messages": [{"role": "user", "content": context.get_prompt()}],
                **cls.extra_fields(model),
            },
        }

    @classmethod
    def extra_fields(cls, model: str) -> dict[str, str]:
        """What else the request body holds for ``model``."""
        return {}

    translate_usage = staticmethod(openai_usage)

    @classmethod
    def translate_response(cls, response: Any) -> dict[str, Any]:  # Any: provider JSON
        return read_reply_object(response, _message_text, cls.label)
