from .openai_translator import OpenAITranslator


class GroqTranslator(OpenAITranslator):
    """Groq's hosted models, such as ``llama-3.3-70b-versatile``."""

    provider = "groq"
    label = "Groq"

    @classmethod
    def extra_fields(cls, model: str) -> dict[str, str]:
        # gpt-oss are reasoning models: at the default effort, hidden reasoning
        # tokens eat Groq's completion cap and the JSON answer comes back empty
        # (finish_reason "length"). Low effort leaves room for the answer.
        return {"reasoning_effort": "low"} if "gpt-oss" in model else {}
