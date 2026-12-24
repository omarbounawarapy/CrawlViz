from .openai_translator import OpenAITranslator


class HuggingFaceTranslator(OpenAITranslator):
    """Hugging Face's inference router.

    The model is a repository name such as ``openai/gpt-oss-120b``; a ``:provider`` ending
    picks which of the router's hosts answers.
    """

    provider = "huggingface"
    label = "Hugging Face"
