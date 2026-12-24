from .openai_translator import OpenAITranslator


class LocalTranslator(OpenAITranslator):
    """A model on the operator's own machine, behind an OpenAI-compatible server: Ollama,
    LM Studio, vLLM and llama.cpp all are."""

    provider = "local"
    label = "local model"
