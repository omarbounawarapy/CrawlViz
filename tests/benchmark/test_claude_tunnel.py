"""The tunnel to Claude: clean calls, recorded usage, limits waited out."""

import asyncio
import json
import time
from pathlib import Path

import pytest

from crawlviz.benchmark.claude_tunnel import ClaudeTunnel, TunnelError, TunnelOverheadError
from crawlviz.llm import LlmContext


def _answer(tokens: int = 700, **changes: object) -> dict[str, object]:
    return {
        "is_error": False,
        "result": '{"results": []}',
        "total_cost_usd": 0.25,
        "usage": {"input_tokens": 2, "cache_creation_input_tokens": tokens, "output_tokens": 9},
        "modelUsage": {"claude-haiku-5-5": {}},
        **changes,
    }


def _command(folder: Path, *answers: object) -> str:
    """A stand-in for ``claude`` that gives these answers in turn, then repeats the last."""
    for i, answer in enumerate(answers):
        (folder / f"answer{i}").write_text(
            answer if isinstance(answer, str) else json.dumps(answer)
        )
    script = folder / "claude"
    script.write_text(
        f"""#!/bin/bash
cat > {folder}/prompt
echo "$PWD $*" >> {folder}/calls
n=$(($(wc -l < {folder}/calls) - 1))
[ -e {folder}/answer$n ] || n={len(answers) - 1}
cat {folder}/answer$n
"""
    )
    script.chmod(0o755)
    return str(script)


def _send(tunnel: ClaudeTunnel, prompt: str = "Note les liens") -> dict[str, object]:
    return asyncio.run(tunnel.send(LlmContext("claude", "claude-haiku-5-5", prompt)))


def test_a_call_is_clean_and_its_usage_is_recorded(tmp_path: Path) -> None:
    calls_file = tmp_path / "usage.jsonl"
    tunnel = ClaudeTunnel(command=_command(tmp_path, _answer()), calls_file=calls_file)
    context = LlmContext("claude", "claude-haiku-5-5", "Note les liens")
    assert asyncio.run(tunnel.send(context)) == {"results": []}
    assert (tmp_path / "prompt").read_text() == "Note les liens"
    folder, *arguments = (tmp_path / "calls").read_text().split()
    assert Path(folder) != Path.cwd()
    assert not Path(folder).exists()
    assert "--model claude-haiku-5-5 --effort medium --tools" in " ".join(arguments)
    assert context.get_usage() == (702, 9)
    record = json.loads(calls_file.read_text())
    assert (record["models"], record["cost_usd"]) == (["claude-haiku-5-5"], 0.25)
    assert (tunnel.calls, tunnel.input_tokens, tunnel.cost_usd) == (1, 702, 0.25)


def test_a_large_overhead_stops_every_later_call(tmp_path: Path) -> None:
    tunnel = ClaudeTunnel(command=_command(tmp_path, _answer(tokens=30_000)))
    for _ in range(2):
        with pytest.raises(TunnelOverheadError, match="30002 input tokens"):
            _send(tunnel)
    assert len((tmp_path / "calls").read_text().splitlines()) == 1


def test_a_usage_limit_is_waited_out(tmp_path: Path) -> None:
    limited = _answer(is_error=True, api_error_status=429, result="limit")
    tunnel = ClaudeTunnel(
        command=_command(tmp_path, limited, limited, _answer()), limit_check_seconds=0.2
    )

    async def run() -> tuple[bool, dict[str, object]]:
        call = asyncio.create_task(tunnel.send(LlmContext("claude", "m", "p")))
        seen = False
        while not call.done():
            seen = seen or tunnel.waiting
            await asyncio.sleep(0.01)
        return seen, await call

    assert asyncio.run(run()) == (True, {"results": []})
    assert not tunnel.waiting
    assert tunnel.calls == 1


@pytest.mark.parametrize(
    "answer", ["not json", "[]", _answer(is_error=True, api_error_status=500, result="down")]
)
def test_a_failed_call_is_an_error(tmp_path: Path, answer: object) -> None:
    with pytest.raises(TunnelError):
        _send(ClaudeTunnel(command=_command(tmp_path, answer)))


def test_the_prompt_is_there_at_once_even_when_the_program_is_busy(tmp_path: Path) -> None:
    """``claude`` gives up on a prompt after 3 s, and embedding a page can take longer."""
    (tmp_path / "answer").write_text(json.dumps(_answer()))
    impatient = tmp_path / "claude"
    impatient.write_text(
        f'#!/bin/bash\nread -r -t 0.3 line || [ -n "$line" ] || exit 1\ncat {tmp_path}/answer\n'
    )
    impatient.chmod(0o755)
    tunnel = ClaudeTunnel(command=str(impatient))

    async def send_while_busy() -> dict[str, object]:
        call = asyncio.create_task(tunnel.send(LlmContext("claude", "claude-haiku-5-5", "Note")))
        while not call.done():
            time.sleep(0.6)  # blocks the loop on purpose
            await asyncio.sleep(0)
        return await call

    assert asyncio.run(send_while_busy()) == {"results": []}
