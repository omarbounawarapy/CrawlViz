from typing import Any

from .endpoints import default_llm_endpoints
from .llm_context import LlmContext
from .reply_object import read_reply_object
from .token_usage import gemini_usage


def _parts_text(response: Any) -> str:  # Any: provider JSON
    """Every text part of the first candidate; an answer can be split across several."""
    parts = response["candidates"][0]["content"]["parts"]
    return "".join(part.get("text", "") for part in parts if isinstance(part, dict))


class GeminiTranslator:
    """Translates between ScoringContext/ExpansionContext and Google's
    Gemini generateContent API format.

    This is the most structurally different of the translators, which
    is exactly why the translation belongs here and nowhere else in the
    system:

    - The model identifier is part of the URL path
      (``/models/{model}:generateContent``), not a body field.
    - The API key goes in an ``x-goog-api-key`` header rather than an
      Authorization header (Gemini also supports the key as a ``?key=``
      query parameter, but a header keeps it out of URLs that might end
      up in access logs).
    - The request body uses ``contents`` / ``parts``, not ``messages``.
    - The response is nested under
      ``candidates[0].content.parts[0].text``, not ``choices``.

    None of this leaks past ``translate_response``: callers still get back
    the same shape (a plain parsed dict) every other translator returns.
    """

    BASE_URL = default_llm_endpoints()["gemini"]

    @staticmethod
    def translate_request(context: LlmContext) -> dict[str, Any]:  # Any: provider JSON
        model = context.get_model_information()
        return {
            "method": "POST",
            "url": f"{GeminiTranslator.BASE_URL}/{model}:generateContent",
            "headers": {
                "x-goog-api-key": context.get_key(),
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            "data": {
                "contents": [{"parts": [{"text": context.get_prompt()}]}],
            },
        }

    translate_usage = staticmethod(gemini_usage)

    @staticmethod
    def translate_response(response: Any) -> dict[str, Any]:  # Any: provider JSON
        return read_reply_object(response, _parts_text, "Gemini")
