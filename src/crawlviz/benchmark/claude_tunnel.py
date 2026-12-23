"""Sends the benchmark's prompts to a Claude model through the ``claude`` command.

Each call starts with a clean context: no tools, settings, project files or earlier turns.
``ClaudeTunnel`` satisfies ``send(context)`` like ``LlmHandler``; wrap it in ``CachedLlm`` so
that every answer is recorded and a rerun replays it. The tokens and the list price of every
call are counted, and appended to ``calls_file`` when one is given.
"""

import asyncio
import json
import tempfile
import time
from pathlib import Path
from typing import Any

from crawlviz.llm import LlmContext, parse_llm_json

SYSTEM_PROMPT = (
    "You answer requests from a program. Reply with the JSON it asks for and nothing else."
)
DEFAULT_EFFORT = "medium"
PARALLEL_CALLS = 2
CALL_TIMEOUT_SECONDS = 300.0
SECONDS_BETWEEN_LIMIT_CHECKS = 300.0
HTTP_TOO_MANY_REQUESTS = 429
# A prompt has at least this many characters per token, even as dense French JSON.
MIN_CHARS_PER_TOKEN = 1.5
# Tokens a call may use beyond its prompt. A clean call was measured at a few hundred; an agent
# session with its tools and project files is tens of thousands.
MAX_OVERHEAD_TOKENS = 3000


class TunnelError(RuntimeError):
    """The command gave no usable answer."""


class TunnelOverheadError(TunnelError):
    """A call used far more tokens than its prompt: the context was not clean."""


class ClaudeTunnel:
    def __init__(
        self,
        effort: str = DEFAULT_EFFORT,
        calls_file: Path | None = None,
        command: str = "claude",
        parallel_calls: int = PARALLEL_CALLS,
        limit_check_seconds: float = SECONDS_BETWEEN_LIMIT_CHECKS,
    ) -> None:
        self.client = None  # LlmHandler's HTTP session; there is none to close here
        self.effort = effort
        self.calls_file = calls_file
        self.command = command
        self.limit_check_seconds = limit_check_seconds
        self.calls = self.input_tokens = self.output_tokens = 0
        self.cost_usd = 0.0
        self._overhead: TunnelOverheadError | None = None
        self._free = asyncio.Semaphore(parallel_calls)
        self._limited = 0

    @property
    def waiting(self) -> bool:
        """True while a call waits for the usage limit to end (see ``PacedLlm``)."""
        return self._limited > 0

    async def send(self, context: LlmContext) -> dict[str, object]:
        """The JSON object the model answered.

        Waits out usage limits.

        Raises:
            TunnelOverheadError: If a call used far more tokens than its prompt. Every later
                call is refused too.
            TunnelError: If the command failed or timed out.
            LlmOutputError: If the answer is not a JSON object.
        """
        async with self._free:
            reply = await self._reply(context)
        usage = reply["usage"]
        input_tokens = sum(
            int(usage.get(kind, 0))
            for kind in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
        )
        output_tokens = int(usage.get("output_tokens", 0))
        context.set_usage(input_tokens, output_tokens)
        self._record(context, reply, input_tokens, output_tokens)
        self._check_overhead(context.get_prompt(), input_tokens)
        return parse_llm_json(str(reply.get("result", "")))

    async def _reply(self, context: LlmContext) -> dict[str, Any]:  # Any: the command's JSON
        while True:
            if self._overhead is not None:
                raise self._overhead
            reply = await self._run(context.get_model_information(), context.get_prompt())
            if not reply.get("is_error"):
                return reply
            if reply.get("api_error_status") != HTTP_TOO_MANY_REQUESTS:
                raise TunnelError(
                    f"claude answered with an error: {str(reply.get('result'))[:200]}"
                )
            self._limited += 1
            try:
                await asyncio.sleep(self.limit_check_seconds)
            finally:
                self._limited -= 1

    async def _run(self, model: str, prompt: str) -> dict[str, Any]:  # Any: the command's JSON
        arguments = ["-p", "--model", model, "--effort", self.effort, "--tools", ""]
        arguments += ["--setting-sources", "", "--strict-mcp-config", "--no-session-persistence"]
        arguments += ["--system-prompt", SYSTEM_PROMPT, "--output-format", "json"]
        # The prompt is a file and not a pipe: the command gives up on a pipe that stays empty
        # for 3 s, and this program can be busy for longer than that before it writes.
        with tempfile.TemporaryDirectory() as empty_folder, tempfile.TemporaryFile() as prompt_file:
            prompt_file.write(prompt.encode())
            prompt_file.seek(0)
            process = await asyncio.create_subprocess_exec(
                self.command,
                *arguments,
                stdin=prompt_file,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=empty_folder,
            )
            try:
                output, errors = await asyncio.wait_for(process.communicate(), CALL_TIMEOUT_SECONDS)
            except TimeoutError:
                raise TunnelError(f"claude gave no answer in {CALL_TIMEOUT_SECONDS:g} s") from None
            finally:
                if process.returncode is None:
                    process.kill()
                    await process.wait()
        try:
            reply = json.loads(output)
        except ValueError:
            detail = errors.decode(errors="replace").strip()[:200]
            raise TunnelError(f"claude ended with {process.returncode}: {detail}") from None
        if not isinstance(reply, dict):
            raise TunnelError("claude did not answer with a JSON object")
        return reply

    def _record(
        self, context: LlmContext, reply: dict[str, Any], input_tokens: int, output_tokens: int
    ) -> None:
        cost = float(reply.get("total_cost_usd") or 0.0)
        self.calls += 1
        self.input_tokens += input_tokens
        self.output_tokens += output_tokens
        self.cost_usd += cost
        if self.calls_file is None:
            return
        record = {
            "time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "models": sorted(reply.get("modelUsage", {})),
            "asked_model": context.get_model_information(),
            "effort": self.effort,
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "cost_usd": cost,
            "duration_ms": reply.get("duration_ms"),
        }
        with self.calls_file.open("a", encoding="utf-8") as calls:
            calls.write(json.dumps(record) + "\n")

    def _check_overhead(self, prompt: str, input_tokens: int) -> None:
        most = len(prompt) / MIN_CHARS_PER_TOKEN + MAX_OVERHEAD_TOKENS
        if input_tokens > most:
            self._overhead = TunnelOverheadError(
                f"A call used {input_tokens} input tokens for a prompt of {len(prompt)} "
                f"characters (at most {most:.0f} expected). No more calls are made."
            )
            raise self._overhead
