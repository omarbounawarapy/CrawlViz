from .openai_translator import OpenAITranslator


class NvidiaTranslator(OpenAITranslator):
    """NVIDIA's hosted models (build.nvidia.com), such as ``meta/llama-3.1-70b-instruct``."""

    provider = "nvidia"
    label = "NVIDIA"
