"""Debug log lines for the trace events (NLP, LLM, network, expansion), one function each."""

from collections.abc import Callable
from typing import Any

from crawlviz.events import (
    EXP_CandidatePruned,
    EXP_CandidateScored,
    EXP_PromptBuilt,
    EXP_SeedsGenerated,
    EXP_SpaceBootstrapped,
    EXP_Triggered,
    # Export
    NLP_FeaturesExtracted,
    NLP_InputReceived,
    NLP_ScoreEmitted,
    NLP_SimilarityScored,
    NLP_VectorComposed,
)
from crawlviz.shared import (
    LLM_PromptBuilt,
    LLM_RequestDispatched,
    LLM_RequestFailed,
    LLM_ResponseParsed,
    LLM_ResponseReceived,
    NET_RequestCreated,
    NET_RequestDispatched,
    NET_RequestFailed,
    NET_ResponseReceived,
    NET_RetryAttempted,
)
from crawlviz.telemetry.debug_line_text import (
    REQUEST_URL_PREVIEW_CHARS,
    SHORT_PREVIEW_CHARS,
    short_trace_id,
    truncate,
)


def _nlp_input_received(e: Any) -> str:
    return (
        f"[NLP] INPUT "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"url={truncate(e.link_url, SHORT_PREVIEW_CHARS)} "
        f"space_size={e.space_size}"
    )


def _nlp_features_extracted(e: Any) -> str:
    top = {k: round(v, 4) for k, v in e.features.items()}
    return (
        f"[NLP] FEATURES "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"url={truncate(e.link_url, SHORT_PREVIEW_CHARS)} "
        f"features={top}"
    )


def _nlp_similarity_scored(e: Any) -> str:
    return (
        f"[NLP] SIMILARITY "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"url={truncate(e.link_url, SHORT_PREVIEW_CHARS)} "
        f"target_sim={round(e.target_similarity, 4)} "
        f"novelty={round(e.novelty_injection, 4)} "
        f"density={round(e.region_density, 4)} "
        f"gap={round(e.coverage_gap, 4)}"
    )


def _nlp_vector_composed(e: Any) -> str:
    return (
        f"[NLP] COMPOSED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"url={truncate(e.link_url, SHORT_PREVIEW_CHARS)} "
        f"raw_sum={round(e.raw_sum, 4)} "
        f"final_score={round(e.final_score, 4)}"
    )


def _nlp_score_emitted(e: Any) -> str:
    return (
        f"[NLP] SCORE_EMITTED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"url={truncate(e.link_url, SHORT_PREVIEW_CHARS)} "
        f"nlp_score={round(e.nlp_score, 4)} "
        f"space_v={e.space_version}"
    )


def _llm_prompt_built(e: Any) -> str:
    return (
        f"[LLM] PROMPT_BUILT "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} "
        f"type={e.llm_type} model={e.model} "
        f"len={e.prompt_len} strategy={e.strategy}"
    )


def _llm_request_dispatched(e: Any) -> str:
    return (
        f"[LLM] DISPATCHED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} type={e.llm_type} model={e.model}"
    )


def _llm_response_received(e: Any) -> str:
    return (
        f"[LLM] RESPONSE "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} "
        f"ok={e.status_ok} latency_ms={round(e.latency_ms, 1)}"
    )


def _llm_response_parsed(e: Any) -> str:
    usage = e.token_usage or {}
    return (
        f"[LLM] PARSED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} "
        f"keys={e.output_keys} "
        f"tokens={usage}"
    )


def _llm_request_failed(e: Any) -> str:
    return (
        f"[LLM] FAILED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} stage={e.stage} "
        f"error={e.error_type}: {truncate(e.error_message)}"
    )


def _net_request_created(e: Any) -> str:
    return (
        f"[NET] CREATED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} "
        f"method={e.method} url={truncate(e.url, REQUEST_URL_PREVIEW_CHARS)} "
        f"auth={e.has_auth_header}"
    )


def _net_request_dispatched(e: Any) -> str:
    return (
        f"[NET] DISPATCHED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} strategy={e.strategy_class}"
    )


def _net_response_received(e: Any) -> str:
    return (
        f"[NET] RESPONSE "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} "
        f"status={e.status_code} "
        f"size={e.response_size_bytes}B "
        f"latency_ms={round(e.latency_ms, 1)}"
    )


def _net_request_failed(e: Any) -> str:
    return (
        f"[NET] FAILED "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} "
        f"type={e.error_type} status={e.status_code} "
        f"error={truncate(e.error_message)}"
    )


def _net_retry_attempted(e: Any) -> str:
    return (
        f"[NET] RETRY "
        f"tid={short_trace_id(e)} node={e.node_id} "
        f"req={e.request_id} "
        f"attempt={e.attempt} reason={e.reason}"
    )


def _exp_triggered(e: Any) -> str:
    return (
        f"[EXP] TRIGGERED "
        f"tid={short_trace_id(e)} blueprint={e.blueprint_id} "
        f"reason={e.trigger_reason} "
        f"topic={truncate(e.target_topic, SHORT_PREVIEW_CHARS)}"
    )


def _exp_prompt_built(e: Any) -> str:
    return (
        f"[EXP] PROMPT_BUILT "
        f"tid={short_trace_id(e)} blueprint={e.blueprint_id} "
        f"style={e.style} n={e.num_descriptions} len={e.prompt_len}"
    )


def _exp_seeds_generated(e: Any) -> str:
    return (
        f"[EXP] SEEDS "
        f"tid={short_trace_id(e)} blueprint={e.blueprint_id} "
        f"count={e.seed_count} source={e.source}"
    )


def _exp_candidate_scored(e: Any) -> str:
    return (
        f"[EXP] CANDIDATE "
        f"tid={short_trace_id(e)} blueprint={e.blueprint_id} "
        f"sim={round(e.target_similarity, 4)} "
        f"seed={truncate(e.seed_preview, SHORT_PREVIEW_CHARS)}"
    )


def _exp_candidate_pruned(e: Any) -> str:
    return (
        f"[EXP] PRUNED "
        f"tid={short_trace_id(e)} blueprint={e.blueprint_id} "
        f"reason={e.reason} threshold={e.threshold} "
        f"seed={truncate(e.seed_preview, SHORT_PREVIEW_CHARS)}"
    )


def _exp_space_bootstrapped(e: Any) -> str:
    return (
        f"[EXP] BOOTSTRAPPED "
        f"tid={short_trace_id(e)} blueprint={e.blueprint_id} "
        f"vectors={e.vectors_added} "
        f"space_v={e.space_version} "
        f"duration_ms={round(e.duration_ms, 1)}"
    )


TRACE_LINE_FORMATTERS: dict[type, Callable[[Any], str]] = {
    NLP_InputReceived: _nlp_input_received,
    NLP_FeaturesExtracted: _nlp_features_extracted,
    NLP_SimilarityScored: _nlp_similarity_scored,
    NLP_VectorComposed: _nlp_vector_composed,
    NLP_ScoreEmitted: _nlp_score_emitted,
    LLM_PromptBuilt: _llm_prompt_built,
    LLM_RequestDispatched: _llm_request_dispatched,
    LLM_ResponseReceived: _llm_response_received,
    LLM_ResponseParsed: _llm_response_parsed,
    LLM_RequestFailed: _llm_request_failed,
    NET_RequestCreated: _net_request_created,
    NET_RequestDispatched: _net_request_dispatched,
    NET_ResponseReceived: _net_response_received,
    NET_RequestFailed: _net_request_failed,
    NET_RetryAttempted: _net_retry_attempted,
    EXP_Triggered: _exp_triggered,
    EXP_PromptBuilt: _exp_prompt_built,
    EXP_SeedsGenerated: _exp_seeds_generated,
    EXP_CandidateScored: _exp_candidate_scored,
    EXP_CandidatePruned: _exp_candidate_pruned,
    EXP_SpaceBootstrapped: _exp_space_bootstrapped,
}
