from typing import Any

from .llm_context import LlmContext
from .reply_object import read_reply_object
from .token_usage import anthropic_usage


def _blocks_text(response: Any) -> str:  # Any: provider JSON
    """The text blocks joined; a model can split its answer across several."""
    return "".join(
        block.get("text", "")
        for block in response["content"]
        if isinstance(block, dict) and block.get("type") == "text"
    )


class AnthropicTranslator:
    """Translates between ScoringContext/ExpansionContext and Anthropic's
    Messages API format.

    Two structural differences from OpenRouterTranslator/OpenAITranslator
    that this translator exists specifically to absorb, so nothing above
    it (ScoringService, NLPService, ResultMapper) has to know about them:

    - Auth is an ``x-api-key`` header plus a required ``anthropic-version``
      header, not ``Authorization: Bearer``.
    - ``max_tokens`` is a required request field with no server-side
      default (unlike OpenAI-shaped APIs, where omitting it is valid).
      CrawlViz's own contexts don't carry a token budget, so this
      translator supplies one fixed default sized for a batched scoring
      or topic-expansion response.
    - The response body is ``content``: a list of typed content blocks,
      not a single ``choices[0].message.content`` string.
    """

    ANTHROPIC_VERSION = "2023-06-01"
    DEFAULT_MAX_TOKENS = 4096

    @staticmethod
    def translate_request(context: LlmContext) -> dict[str, Any]:  # Any: provider JSON
        return {
            "method": "POST",
            "url": "https://api.anthropic.com/v1/messages",
            "headers": {
                "x-api-key": context.get_key(),
                "anthropic-version": AnthropicTranslator.ANTHROPIC_VERSION,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            "data": {
                "model": context.get_model_information(),
                "max_tokens": AnthropicTranslator.DEFAULT_MAX_TOKENS,
                "messages": [{"role": "user", "content": context.get_prompt()}],
            },
        }

    translate_usage = staticmethod(anthropic_usage)

    @staticmethod
    def translate_response(response: Any) -> dict[str, Any]:  # Any: provider JSON
        return read_reply_object(response, _blocks_text, "Anthropic")
