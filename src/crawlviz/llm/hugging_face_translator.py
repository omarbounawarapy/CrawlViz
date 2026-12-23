from typing import Any

from .llm_context import LlmContext
from .openai_translator import OpenAITranslator


class HuggingFaceTranslator(OpenAITranslator):
    """Hugging Face's inference router, which speaks the OpenAI Chat Completions format.

    The model is a repository name such as ``openai/gpt-oss-120b``; a ``:provider`` ending
    picks which of the router's hosts answers.
    """

    @staticmethod
    def translate_request(context: LlmContext) -> dict[str, Any]:  # Any: provider JSON
        request = OpenAITranslator.translate_request(context)
        return {**request, "url": "https://router.huggingface.co/v1/chat/completions"}
