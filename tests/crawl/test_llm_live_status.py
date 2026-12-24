"""A live crawl records its LLM calls beside its event log and reports them to its board."""

import asyncio
import json
from pathlib import Path
from unittest.mock import create_autospec

import aiohttp
import pytest

from crawlviz.config import RuntimePaths
from crawlviz.contracts import LlmStatus
from crawlviz.crawl import Crawler
from crawlviz.crawl.llm_clients import build_call_log
from crawlviz.llm import (
    LLM_CALLS_FILE_NAME,
    CallBudget,
    KeyManager,
    LlmHandler,
    RetryPolicy,
    TokenUsage,
)
from crawlviz.scoring import ScoringContext
from crawlviz.telemetry import StatusBoard

PROVIDER = "openai"
MODEL = "model-x"
CALL_CAP = 2
INPUT_TOKENS = 120
OUTPUT_TOKENS = 30
ANSWER = {
    "choices": [{"message": {"content": '{"score": 80}'}}],
    "usage": {"prompt_tokens": INPUT_TOKENS, "completion_tokens": OUTPUT_TOKENS},
}


class ScriptedClient:
    """Gives each request the next answer or error; None never answers."""

    def __init__(self, *answers: object) -> None:
        self.answers = list(answers)

    async def emit_request(self, params: dict[str, object]) -> object:
        answer = self.answers.pop(0)
        if isinstance(answer, BaseException):
            raise answer
        if answer is None:
            await asyncio.Event().wait()
        return answer


def _http_error(status: int) -> aiohttp.ClientResponseError:
    request = create_autospec(aiohttp.RequestInfo, instance=True)
    return aiohttp.ClientResponseError(request, (), status=status)


@pytest.fixture
def key_manager(monkeypatch: pytest.MonkeyPatch) -> KeyManager:
    monkeypatch.setattr(KeyManager, "load_keys", lambda self: {PROVIDER: ["sk-test"]})
    return KeyManager(keys_file=Path("unused-keys.json"))


class LiveLlm:
    """The handler a crawl builds, with a scripted provider behind it."""

    def __init__(
        self, run_dir: Path, key_manager: KeyManager, *answers: object, **caps: int
    ) -> None:
        self.board = StatusBoard()
        self.budget = CallBudget(CALL_CAP, **caps)
        self.calls_file = run_dir / LLM_CALLS_FILE_NAME
        self.waits: list[LlmStatus] = []
        self.handler = LlmHandler(
            key_manager,
            client=ScriptedClient(*answers),
            call_log=build_call_log(run_dir, self.budget, self.board),
        )
        self.handler.retry_policy = RetryPolicy(max_retries=1, sleep=self._note_the_wait)

    async def _note_the_wait(self, seconds: float) -> None:
        self.waits.append(self.entry())

    def entry(self) -> LlmStatus:
        entry = self.board.snapshot().subsystems["llm"]
        assert isinstance(entry, LlmStatus)
        return entry

    async def call(self) -> None:
        self.budget.take(1)
        await self.handler.send(ScoringContext(PROVIDER, MODEL, "page text"))


async def test_an_answered_call_reaches_the_board_and_the_run_folder(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    live = LiveLlm(tmp_path / "run", key_manager, ANSWER)

    await live.call()

    entry = live.entry()
    assert (entry.state, entry.facts.provider, entry.facts.model) == ("ready", PROVIDER, MODEL)
    assert (entry.facts.calls, entry.facts.budget_calls, entry.facts.in_flight) == (1, CALL_CAP, 0)
    assert (entry.facts.input_tokens, entry.facts.output_tokens) == (INPUT_TOKENS, OUTPUT_TOKENS)
    assert entry.facts.estimated_cost_usd is None  # no price is known for the model
    (line,) = live.calls_file.read_text().splitlines()
    record = json.loads(line)
    # Both are the evidence behind a page's score.
    assert (record["outcome"], record["rendered_prompt"]) == ("ok", "[user]\npage text")
    assert json.loads(record["raw_reply"]) == {"score": 80}
    assert live.calls_file.stat().st_mode & 0o077 == 0  # only the owner may read it


async def test_a_rate_limited_call_is_waiting_until_its_retry(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    live = LiveLlm(tmp_path, key_manager, _http_error(429), ANSWER)

    await live.call()

    (waiting,) = live.waits
    assert (waiting.state, waiting.reason) == ("waiting", "rate_limited")
    assert waiting.retry_at is not None
    assert live.entry().state == "ready"


async def test_a_rejected_key_fails_the_llm_on_the_board(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    live = LiveLlm(tmp_path, key_manager, _http_error(401))

    with pytest.raises(aiohttp.ClientResponseError):
        await live.call()

    assert (live.entry().state, live.entry().reason) == ("failed", "keys_missing")
    assert live.entry().facts.failed_calls == 1


async def test_the_last_call_under_the_cap_exhausts_the_budget(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    live = LiveLlm(tmp_path, key_manager, ANSWER, ANSWER)

    await live.call()
    await live.call()

    assert (live.entry().state, live.entry().reason) == ("waiting", "budget_exhausted")


async def test_calls_refused_after_the_last_call_reach_the_board(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    live = LiveLlm(tmp_path, key_manager, ANSWER)
    await live.call()

    live.budget.take(CALL_CAP)

    assert (live.entry().state, live.entry().reason) == ("waiting", "budget_exhausted")
    assert live.entry().facts.calls_refused == 1


async def test_a_cancelled_call_is_no_longer_in_flight(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    live = LiveLlm(tmp_path, key_manager, None)
    task = asyncio.create_task(live.call())
    while live.entry().facts.in_flight == 0:
        await asyncio.sleep(0)

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert live.entry().facts.in_flight == 0


async def test_a_call_whose_record_cannot_be_written_still_ends_on_the_board(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    not_a_folder = tmp_path / "run"
    not_a_folder.write_text("")
    live = LiveLlm(not_a_folder, key_manager, ANSWER)

    await live.call()

    assert (live.entry().facts.calls, live.entry().facts.in_flight) == (1, 0)


def test_the_crawler_gives_its_handler_the_call_log(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    paths = RuntimePaths.under(tmp_path)
    crawler = Crawler("wikiMD.json", paths=paths, key_manager=key_manager)

    handler = crawler._setup_traceability()[2]

    call_log = handler.call_log
    assert call_log.recorder.path == paths.export_dir / crawler.crawl_id / LLM_CALLS_FILE_NAME
    assert call_log.recorder.budget is crawler.call_budget
    assert call_log.status.reporter is crawler.status_board


def test_the_crawler_estimates_costs_from_the_price_file(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    paths = RuntimePaths.under(tmp_path)
    price = {"input_usd_per_million": 1.0, "output_usd_per_million": 2.0}
    paths.llm_prices_file.write_text(json.dumps({"prices": {PROVIDER: {MODEL: price}}}))

    handler = Crawler("wikiMD.json", paths=paths, key_manager=key_manager)._setup_traceability()[2]

    usage = TokenUsage(input_tokens=1_000_000, output_tokens=500_000)
    prices = handler.call_log.recorder.cost_table
    assert prices.estimate_cost_usd(PROVIDER, MODEL, usage) == 2.0
    assert prices.estimate_cost_usd("local", "any", usage) == 0.0


async def test_the_board_shows_the_caps_and_says_when_tokens_run_out(
    tmp_path: Path, key_manager: KeyManager
) -> None:
    live = LiveLlm(tmp_path / "run", key_manager, ANSWER, max_tokens=100)

    await live.call()

    assert live.entry().facts.budget_tokens == 100
    assert (live.entry().state, live.entry().reason) == ("waiting", "budget_exhausted")


def test_a_crawl_is_built_without_a_keys_file_as_a_local_model_needs_none(tmp_path: Path) -> None:
    paths = RuntimePaths.under(tmp_path)
    crawler = Crawler("wikiMD.json", paths=paths)

    crawler._setup_traceability()

    assert crawler.key_manager is not None
    assert crawler.key_manager.registry == {}
