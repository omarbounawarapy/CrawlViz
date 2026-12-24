import time
import uuid
from typing import TYPE_CHECKING, Any, Literal

from crawlviz.shared.network_trace_events import (
    NET_RequestCreated,
    NET_RequestDispatched,
    NET_RequestFailed,
    NET_ResponseReceived,
)
from crawlviz.shared.redaction import is_secret_name, safe_error_message, sanitize_url
from crawlviz.shared.trace_context import get_trace

if TYPE_CHECKING:
    from crawlviz.shared.network_client import NetworkClient
    from crawlviz.shared.trace_emitter import TraceEmitter


def _error_type(error: Exception) -> Literal["timeout", "connection", "http_error", "unknown"]:
    name = type(error).__name__
    if "Timeout" in name:
        return "timeout"
    if "ClientConnector" in name or "Connection" in name:
        return "connection"
    if "ClientResponse" in name or "HTTPError" in name:
        return "http_error"
    return "unknown"


class TracedNetworkClient:
    """Drop-in wrapper around NetworkClient that emits NET_* trace events
    without modifying request/response logic.

    Example:
        raw_client = NetworkClient()
        traced_client = TracedNetworkClient(raw_client, tracer)
        llm_handler = LlmHandler(key_manager, client=traced_client)
    """

    def __init__(self, inner: "NetworkClient", tracer: "TraceEmitter") -> None:
        self._inner = inner
        self._tracer = tracer

    def __getattr__(self, name: str) -> Any:  # Any: whatever the client has
        return getattr(self._inner, name)

    async def emit_request(self, params: dict[str, Any]) -> Any:  # Any: provider JSON or text
        trace_id, node_id = get_trace()
        request_id = uuid.uuid4().hex[:10]

        method = params.get("method", "GET").upper()
        url = sanitize_url(params.get("url", ""))
        headers = params.get("headers") or {}
        has_auth = any(is_secret_name(name) for name in headers)

        await self._tracer.emit(
            NET_RequestCreated(
                trace_id=trace_id,
                node_id=node_id,
                request_id=request_id,
                method=method,
                url=url,
                has_auth_header=has_auth,
            )
        )

        strategy_name: Literal["GetRequestStrategy", "PostRequestStrategy"] = (
            "PostRequestStrategy" if method == "POST" else "GetRequestStrategy"
        )
        await self._tracer.emit(
            NET_RequestDispatched(
                trace_id=trace_id,
                node_id=node_id,
                request_id=request_id,
                strategy_class=strategy_name,
            )
        )

        t0 = time.monotonic()
        try:
            response = await self._inner.emit_request(params)
            latency_ms = (time.monotonic() - t0) * 1000

            # Response size heuristic -- works for str/dict/bytes.
            if isinstance(response, (str, bytes)):
                size = len(response)
            elif isinstance(response, dict):
                size = len(str(response))
            else:
                size = 0

            await self._tracer.emit(
                NET_ResponseReceived(
                    trace_id=trace_id,
                    node_id=node_id,
                    request_id=request_id,
                    status_code=200,  # aiohttp already raised on non-2xx
                    response_size_bytes=size,
                    latency_ms=latency_ms,
                )
            )
            return response

        except Exception as exc:
            latency_ms = (time.monotonic() - t0) * 1000
            status_code = getattr(exc, "status", None)

            await self._tracer.emit(
                NET_RequestFailed(
                    trace_id=trace_id,
                    node_id=node_id,
                    request_id=request_id,
                    error_type=_error_type(exc),
                    error_message=safe_error_message(exc),
                    status_code=status_code,
                )
            )
            raise

    async def close(self) -> None:
        await self._inner.close()
