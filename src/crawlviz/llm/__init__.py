"""The LLM domain: provider handler and translators, keys, endpoints, the typed layer, call budget
and the LLM entry on the status board.

The typed layer has no caller yet: callers move to it one at a time, and `LlmHandler` goes last.
Other areas import from here only (ARCH-2).
"""

from .anthropic_translator import AnthropicTranslator
from .call_budget import CallBudget
from .call_log import LlmCallLog
from .call_recorder import LLM_CALLS_FILE_NAME, LlmCallRecorder, LlmCallTotals
from .connection_check import ConnectionCheck, ConnectionProblem, ConnectionReport
from .cost_table import CostTable, ModelPrice, load_cost_table, load_crawl_prices
from .endpoints import KEYLESS_PROVIDERS, default_llm_endpoints
from .gemini_translator import GeminiTranslator
from .groq_translator import GroqTranslator
from .hugging_face_translator import HuggingFaceTranslator
from .json_output import (
    LlmOutputError,
    RepairCall,
    ValidatedOutput,
    describe_validation_error,
    parse_and_validate,
    parse_llm_json,
    validate_llm_output,
)
from .key_manager import KeyManager
from .llm_context import LlmContext
from .llm_contracts import (
    VALID_RELEVANCE_TYPES,
    ExpansionSeeds,
    Outcomes,
    ScoredLink,
    parse_expansion_seeds,
    parse_scored_link,
)
from .llm_handler import LlmHandler, RetryPolicy
from .llm_status import LlmState, LlmStatusTracker, RecentCalls, llm_facts, llm_state
from .model_catalog import ModelCatalog, ModelListError, ModelListKeyError, OfferedModel
from .nvidia_translator import NvidiaTranslator
from .open_router_translator import OpenRouterTranslator
from .openai_translator import OpenAITranslator
from .prompt_reading import candidate_urls, full_candidate_urls
from .prompt_registry import PromptFileError, PromptRegistry, RenderedPrompt
from .prompts import SCORING_RULES, SCORING_SYSTEM_PROMPT, STRATEGIES, PromptBuilder
from .recorded_answers import AnswerNotRecordedError, AnswerReplay, RecordedAnswers, ReplayedLlm
from .recorded_sender import RecordedSender
from .request_timeouts import RequestTimeouts
from .settings import LLM_DEFAULT_ENDPOINTS, LlmConfig, PromptsConfig, ProvidersConfig
from .traced_llm_handler import TracedLlmHandler
from .types import (
    LLM_CALL_RECORD_SCHEMA_VERSION,
    CallOutcome,
    ChatRole,
    LlmCallError,
    LlmCallRecord,
    LlmClient,
    LlmMessage,
    LlmMissingKeyError,
    LlmRequest,
    LlmResponse,
    LlmTimeoutError,
    TokenUsage,
    render_messages,
)

__all__ = [
    "KEYLESS_PROVIDERS",
    "LLM_CALLS_FILE_NAME",
    "LLM_CALL_RECORD_SCHEMA_VERSION",
    "LLM_DEFAULT_ENDPOINTS",
    "SCORING_RULES",
    "SCORING_SYSTEM_PROMPT",
    "STRATEGIES",
    "VALID_RELEVANCE_TYPES",
    "AnswerNotRecordedError",
    "AnswerReplay",
    "AnthropicTranslator",
    "CallBudget",
    "CallOutcome",
    "ChatRole",
    "ConnectionCheck",
    "ConnectionProblem",
    "ConnectionReport",
    "CostTable",
    "ExpansionSeeds",
    "GeminiTranslator",
    "GroqTranslator",
    "HuggingFaceTranslator",
    "KeyManager",
    "LlmCallError",
    "LlmCallLog",
    "LlmCallRecord",
    "LlmCallRecorder",
    "LlmCallTotals",
    "LlmClient",
    "LlmConfig",
    "LlmContext",
    "LlmHandler",
    "LlmMessage",
    "LlmMissingKeyError",
    "LlmOutputError",
    "LlmRequest",
    "LlmResponse",
    "LlmState",
    "LlmStatusTracker",
    "LlmTimeoutError",
    "ModelCatalog",
    "ModelListError",
    "ModelListKeyError",
    "ModelPrice",
    "NvidiaTranslator",
    "OfferedModel",
    "OpenAITranslator",
    "OpenRouterTranslator",
    "Outcomes",
    "PromptBuilder",
    "PromptFileError",
    "PromptRegistry",
    "PromptsConfig",
    "ProvidersConfig",
    "RecentCalls",
    "RecordedAnswers",
    "RecordedSender",
    "RenderedPrompt",
    "RepairCall",
    "ReplayedLlm",
    "RequestTimeouts",
    "RetryPolicy",
    "ScoredLink",
    "TokenUsage",
    "TracedLlmHandler",
    "ValidatedOutput",
    "candidate_urls",
    "default_llm_endpoints",
    "describe_validation_error",
    "full_candidate_urls",
    "llm_facts",
    "llm_state",
    "load_cost_table",
    "load_crawl_prices",
    "parse_and_validate",
    "parse_expansion_seeds",
    "parse_llm_json",
    "parse_scored_link",
    "render_messages",
    "validate_llm_output",
]
