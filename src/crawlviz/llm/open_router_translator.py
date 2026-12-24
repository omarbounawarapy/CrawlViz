from .openai_translator import OpenAITranslator


class OpenRouterTranslator(OpenAITranslator):
    """OpenRouter, which passes a request on to the provider the model name starts with."""

    provider = "openrouter"
    label = "OpenRouter"
