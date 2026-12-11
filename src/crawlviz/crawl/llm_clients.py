"""Builds the traced HTTP client and LLM handler a real crawl scores with."""

from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.llm import KeyManager, LlmHandler, TracedLlmHandler
from crawlviz.shared import NetworkClient, TracedNetworkClient, TraceEmitter


def build_traced_llm(
    config: RuntimeConfig, key_manager: KeyManager, tracer: TraceEmitter
) -> tuple[TracedNetworkClient, TracedLlmHandler]:
    """The LLM client stack: every request and response also emits a trace event."""
    fetch = config.fetch
    # LLM endpoints are chosen by the operator (a local server is allowed),
    # unlike page URLs, which come from crawled pages.
    traced_network = TracedNetworkClient(
        NetworkClient(
            fetch.http_total_timeout, fetch.http_connect_timeout, allow_private_addresses=True
        ),
        tracer,
    )
    traced_llm = TracedLlmHandler(
        LlmHandler(
            key_manager,
            client=traced_network,
            max_tokens=config.llm.max_tokens,
            temperature=config.llm.temperature,
            endpoints=config.providers.endpoints,
        ),
        tracer,
    )
    return traced_network, traced_llm
