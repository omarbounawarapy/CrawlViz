"""Labelling a recorded graph: the merge, the stop after failed batches, what a failure prints."""

import json
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import aiohttp
import pytest
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from crawlviz.benchmark import FrozenGraph, label_graph


def test_merge_writes_graded_labels_the_rubric_hash_and_a_derived_relevant(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    graph = FrozenGraph(
        seed="A",
        pages={
            n: {"title": n, "text": "t", "relevant": None, "links": []} for n in ("A", "B", "C")
        },
    )
    path = tmp_path / "g.json"
    graph.save(path)
    labels = tmp_path / "labels.jsonl"
    labels.write_text(
        "".join(
            json.dumps({"page": n, "label": v}) + "\n"
            for n, v in zip("ABC", (2, 1, 0), strict=True)
        )
    )
    label_graph.merge(FrozenGraph.load(path), path, labels)
    data = json.loads(path.read_text())
    assert {n: data["pages"][n]["label"] for n in "ABC"} == {"A": 2, "B": 1, "C": 0}
    assert {n: data["pages"][n]["relevant"] for n in "ABC"} == {"A": True, "B": False, "C": False}
    assert data["rubric_sha256"] == label_graph.rubric_sha()
    assert FrozenGraph.load(path).relevant() == {"A", "B"}  # the runner reads label >= 1


def test_label_log_is_per_graph(tmp_path: Path) -> None:
    assert label_graph.labels_path(tmp_path / "isi.json") == tmp_path / "isi_labels.jsonl"


Judge = Callable[[Any, list[dict[str, Any]]], Awaitable[None]]


class _ClosableClient:
    """Stands in for the provider's HTTP session and records whether it was closed."""

    def __init__(self) -> None:
        self.closed = False

    async def close(self) -> None:
        self.closed = True


async def _label_with_judge(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    judge: Judge | None = None,
    client: _ClosableClient | None = None,
) -> None:
    """Runs label_graph.label on 100 fake pages (p0..p99) with no keys, network or waits.

    Without a judge the real one runs, against an LLM that never gives a usable answer.
    """
    graph = FrozenGraph(
        seed="a",
        pages={
            f"p{i}": {"title": "t", "text": "x", "relevant": None, "links": []} for i in range(100)
        },
    )

    session = client or _ClosableClient()

    class _Llm:
        misses = 0
        inner = type("I", (), {"client": session})()

        async def send(self, context: Any) -> dict[str, Any]:
            return {}

    async def no_sleep(_: float) -> None:
        pass

    if judge is not None:
        monkeypatch.setattr(label_graph, "judge", judge)
    monkeypatch.setattr(label_graph, "CachedLlm", lambda *a, **k: _Llm())
    monkeypatch.setattr(label_graph, "retry_free_handler", lambda *a, **k: None)
    monkeypatch.setattr("crawlviz.benchmark.label_graph.asyncio.sleep", no_sleep)
    await label_graph.label(graph, tmp_path / "k.json", tmp_path / "l.jsonl")


async def test_label_graph_stops_after_consecutive_failed_batches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[int] = []

    async def failing_judge(llm: Any, rows: list[dict[str, Any]]) -> None:
        calls.append(len(rows))
        raise RuntimeError("no usable answer")

    await _label_with_judge(tmp_path, monkeypatch, failing_judge)
    assert len(calls) == label_graph.MAX_CONSECUTIVE_FAILURES


async def test_a_provider_timeout_counts_as_a_failed_batch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    # aiohttp's total timeout raises a plain TimeoutError, which is not a ClientError.
    calls: list[int] = []

    async def timing_out_judge(llm: Any, rows: list[dict[str, Any]]) -> None:
        calls.append(len(rows))
        raise TimeoutError

    client = _ClosableClient()
    await _label_with_judge(tmp_path, monkeypatch, timing_out_judge, client)
    assert len(calls) == label_graph.MAX_CONSECUTIVE_FAILURES
    wait = label_graph.FAILED_BATCH_WAIT_SECONDS
    assert f"batch at p0 failed: TimeoutError; waiting {wait} s" in capsys.readouterr().out
    assert client.closed


async def test_label_graph_closes_the_client_when_labelling_raises(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    class _UnexpectedError(Exception):
        pass

    async def broken_judge(llm: Any, rows: list[dict[str, Any]]) -> None:
        raise _UnexpectedError

    client = _ClosableClient()
    with pytest.raises(_UnexpectedError):
        await _label_with_judge(tmp_path, monkeypatch, broken_judge, client)
    assert client.closed


FAKE_API_KEY = "sk-test-SECRET123"
KEY_FRAGMENT_LENGTH = 6  # no run of this many key characters may reach the output


def _provider_rejection() -> aiohttp.ClientResponseError:
    return _response_error(status=401)


def _response_error(status: int = 0) -> aiohttp.ClientResponseError:
    """A response error as aiohttp raises it: its repr carries the request headers and key."""

    url = URL("https://api.example.test/v1/chat/completions")
    headers = CIMultiDict(
        [
            ("Authorization", f"Bearer {FAKE_API_KEY}"),
            ("x-api-key", FAKE_API_KEY),
            ("x-goog-api-key", FAKE_API_KEY),
        ]
    )
    request = aiohttp.RequestInfo(url, "POST", CIMultiDictProxy(headers), url)
    return aiohttp.ClientResponseError(request, (), status=status, message="Unauthorized")


def _dropped_connection() -> aiohttp.ServerDisconnectedError:
    # Defence in depth: a real disconnect never quotes a key; the summary must not rely on that.
    return aiohttp.ServerDisconnectedError(f"closed while sending key {FAKE_API_KEY}")


def _error_quoting_the_key() -> RuntimeError:
    return RuntimeError(f"provider said: invalid key {FAKE_API_KEY}")


@pytest.mark.parametrize(
    ("make_error", "summary"),
    [
        (_provider_rejection, "ClientResponseError (HTTP 401)"),
        (_response_error, "ClientResponseError"),  # no status known
        (_dropped_connection, "ServerDisconnectedError"),
        (_error_quoting_the_key, "RuntimeError"),
    ],
)
async def test_a_failed_label_batch_prints_the_error_class_and_status_never_the_key(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    make_error: Callable[[], Exception],
    summary: str,
) -> None:
    # The label job's output is the benchmark job log, which the UI shows.
    async def failing_judge(llm: Any, rows: list[dict[str, Any]]) -> None:
        raise make_error()

    await _label_with_judge(tmp_path, monkeypatch, failing_judge)
    out = capsys.readouterr().out
    fragments = {
        FAKE_API_KEY[i : i + KEY_FRAGMENT_LENGTH]
        for i in range(len(FAKE_API_KEY) - KEY_FRAGMENT_LENGTH + 1)
    }
    assert sorted(f for f in fragments if f in out) == []
    for header_trace in ("authorization", "api-key", "bearer", "requestinfo", "headers"):
        assert header_trace not in out.lower()
    wait = label_graph.FAILED_BATCH_WAIT_SECONDS
    assert f"batch at p0 failed: {summary}; waiting {wait} s" in out


async def test_a_batch_the_judge_cannot_label_is_reported_by_name(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    # The failure line shows only the error class, so the class has to say what went wrong.
    await _label_with_judge(tmp_path, monkeypatch)
    wait = label_graph.FAILED_BATCH_WAIT_SECONDS
    assert f"batch at p0 failed: NoUsableAnswerError; waiting {wait} s" in capsys.readouterr().out
