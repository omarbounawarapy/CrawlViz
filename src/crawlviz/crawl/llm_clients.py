"""Builds the traced HTTP client and LLM handler a real crawl scores with."""

from pathlib import Path

from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.events import StatusReporter
from crawlviz.llm import (
    LLM_CALLS_FILE_NAME,
    AnswerReplay,
    CallBudget,
    CostTable,
    KeyManager,
    LlmCallLog,
    LlmCallRecorder,
    LlmHandler,
    LlmStatusTracker,
    ReplayedLlm,
    RequestTimeouts,
    TracedLlmHandler,
)
from crawlviz.shared import NetworkClient, TracedNetworkClient, TraceEmitter


def build_call_log(
    run_dir: Path,
    budget: CallBudget,
    reporter: StatusReporter,
    prices: CostTable | None = None,
) -> LlmCallLog:
    """Records a crawl's LLM calls beside its event log and reports them to its status board."""
    # The prompt and the reply are kept: they are the evidence behind a page's score.
    recorder = LlmCallRecorder(
        run_dir / LLM_CALLS_FILE_NAME,
        cost_table=prices,
        budget_calls=budget.limit,
        budget=budget,
        store_text=True,
    )
    status = LlmStatusTracker(reporter, budget=budget)
    budget.on_refused = status.refresh
    return LlmCallLog(recorder, status)


def build_traced_llm(
    config: RuntimeConfig,
    key_manager: KeyManager,
    tracer: TraceEmitter,
    call_log: LlmCallLog,
    replay: AnswerReplay | None = None,
) -> tuple[TracedNetworkClient, TracedLlmHandler]:
    """The LLM client stack: every request and response also emits a trace event.
    With ``replay`` only prompts without a recorded answer reach the model."""
    fetch = config.fetch
    timeouts = RequestTimeouts.from_settings(
        config.llm.request_timeout_seconds, fetch.http_total_timeout
    )
    # LLM endpoints are chosen by the operator (a local server is allowed),
    # unlike page URLs, which come from crawled pages.
    traced_network = TracedNetworkClient(
        NetworkClient(timeouts.longest, fetch.http_connect_timeout, allow_private_addresses=True),
        tracer,
    )
    handler = LlmHandler(
        key_manager,
        client=traced_network,
        max_tokens=config.llm.max_tokens,
        temperature=config.llm.temperature,
        endpoints=config.providers.endpoints,
        call_log=call_log,
        timeouts=timeouts,
    )
    llm = handler if replay is None else ReplayedLlm(replay.answers, call_log, handler)
    return traced_network, TracedLlmHandler(llm, tracer)
