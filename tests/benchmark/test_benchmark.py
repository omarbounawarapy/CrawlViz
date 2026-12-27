"""The frozen-graph benchmark runs policies through the real pipelines."""

from collections.abc import Awaitable
from crawlviz.shared import Link, Node
from crawlviz.llm import LlmContext
from crawlviz.fetch import RetryStage
from crawlviz.config.runtime_config import RuntimeConfig
from crawlviz.benchmark.llm_cache import CachedLlm
from crawlviz.benchmark import FrozenGraph, RunResult
from typing import Any, cast
from pathlib import Path
import pytest

from crawlviz.benchmark import POLICIES, run_policy, synthetic_graph
from crawlviz.nlp.embedding_engine import HashingEmbeddingEngine
from crawlviz.llm import candidate_urls
from crawlviz.offline import ScriptedLlm


@pytest.mark.slow
async def test_every_policy_fills_the_budget_on_a_connected_graph() -> None:
    graph = synthetic_graph(n_pages=200, seed=1)
    for name in POLICIES:
        result = await run_policy(graph, name, 40)
        assert len(result.visited) == 40, name
        assert len(set(result.visited)) == 40, name


@pytest.mark.slow
@pytest.mark.method_guard
async def test_same_seed_gives_the_same_visit_order() -> None:
    graph = synthetic_graph(n_pages=200, seed=2)
    first = await run_policy(graph, "random", 40, seed=5)
    second = await run_policy(graph, "random", 40, seed=5)
    assert first.visited == second.visited


@pytest.mark.slow
async def test_oracle_beats_bfs_and_lexical_beats_random() -> None:
    # Summed over several graphs: one graph's gap can be inside the noise.
    found = dict.fromkeys(POLICIES, 0)
    for seed in range(4):
        graph = synthetic_graph(n_pages=300, seed=seed)
        for name in POLICIES:
            found[name] += (await run_policy(graph, name, 80)).found(80)
    assert found["oracle"] > found["bfs"]
    assert found["anchor_lexical"] > found["random"]


# --- Threats to the validity of a measurement -------------------------------


@pytest.mark.slow
@pytest.mark.method_guard
async def test_visit_order_does_not_depend_on_scoring_latency() -> None:
    # Lockstep: a page is fetched only after the previous page's scoring has landed.
    import asyncio

    from crawlviz.benchmark import policies, runner

    class Slow(policies.AnchorLexical):
        delay = 0.0

        async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
            await asyncio.sleep(Slow.delay)
            return await super().score_links(links, parent)

    graph = synthetic_graph(n_pages=300, seed=1)
    policies.POLICIES["slow"] = Slow
    try:
        orders = []
        for delay in (0.0, 0.03):
            Slow.delay = delay
            orders.append((await runner.run_policy(graph, "slow", 40)).visited)
    finally:
        del policies.POLICIES["slow"]
    assert orders[0] == orders[1]


async def test_space_growth_is_committed_by_count_not_by_clock() -> None:
    import asyncio

    from crawlviz.benchmark.lockstep import CountedFlush

    class Nlp:
        async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
            return links

        async def update_space(self, results: list[Link]) -> None:
            pass

    class Updater:
        flushes = 0

        async def force_flush(self) -> None:
            Updater.flushes += 1

    nlp = CountedFlush(Nlp(), Updater(), every=3)
    seen = []
    for i in range(7):
        await asyncio.sleep(0.02 if i % 2 else 0)  # timing must not matter
        await nlp.update_space([])
        seen.append(Updater.flushes)
    assert seen == [0, 0, 1, 1, 1, 2, 2]


async def test_a_run_whose_scoring_fails_is_invalid() -> None:
    from crawlviz.benchmark import policies, runner

    class Broken(policies.Bfs):
        async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
            raise RuntimeError("llm unavailable")

    policies.POLICIES["broken"] = Broken
    try:
        result = await runner.run_policy(synthetic_graph(n_pages=100, seed=1), "broken", 20)
    finally:
        del policies.POLICIES["broken"]
    assert not result.health.valid
    assert result.health.scoring_failures > 0
    assert any("pages" in p or "gave up" in p for p in result.health.problems)


async def test_a_healthy_run_is_valid() -> None:
    from crawlviz.benchmark import run_policy

    result = await run_policy(synthetic_graph(n_pages=100, seed=1), "bfs", 20)
    assert result.health.valid, result.health.problems


def test_handled_empty_answers_are_reported_but_do_not_invalidate() -> None:
    from crawlviz.benchmark.run_health import HealthMonitor, assess

    class Retry:
        max_scoring_retries = 3
        _scoring_retry_counts = {"n1": 1}  # retried once, then scored

    monitor = HealthMonitor()
    monitor.empties_seen, monitor.failures_seen = 2, 1
    health = assess(10, list(range(10)), monitor, cast(RetryStage, Retry()))
    assert health.valid and health.empty_results == 2 and health.scoring_failures == 1

    Retry._scoring_retry_counts = {"n1": 4}  # gave up: required work never completed
    assert not assess(10, list(range(10)), monitor, cast(RetryStage, Retry())).valid


@pytest.mark.slow
@pytest.mark.method_guard
async def test_visit_order_survives_irregular_scoring_latency() -> None:
    import asyncio
    import random

    from crawlviz.benchmark import policies, runner

    class Jittery(policies.AnchorLexical):
        rng = random.Random(0)
        max_delay = 0.0

        async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
            await asyncio.sleep(Jittery.rng.random() * Jittery.max_delay)
            return await super().score_links(links, parent)

    graph = synthetic_graph(n_pages=300, seed=2)
    policies.POLICIES["jittery"] = Jittery
    try:
        orders = []
        for max_delay in (0.0, 0.02, 0.05):
            Jittery.max_delay = max_delay
            orders.append((await runner.run_policy(graph, "jittery", 40)).visited)
    finally:
        del policies.POLICIES["jittery"]
    assert orders[0] == orders[1] == orders[2]


def test_an_exhausted_frontier_is_a_valid_early_finish_but_a_stall_is_not() -> None:
    from crawlviz.benchmark.run_health import HealthMonitor, assess

    class Retry:
        max_scoring_retries = 3
        _scoring_retry_counts: dict[str, int] = {}

    early = assess(
        100, list(range(40)), HealthMonitor(), cast(RetryStage, Retry()), frontier_empty=True
    )
    assert (
        early.valid and early.status == "completed_early" and early.reason == "frontier_exhausted"
    )
    stalled = assess(
        100, list(range(40)), HealthMonitor(), cast(RetryStage, Retry()), frontier_empty=False
    )
    assert not stalled.valid and stalled.status == "failed"


def test_found_counts_neighbourhood_and_direct_targets_separately() -> None:
    result = RunResult("x", list("abcde"), [0, 1, 2, 0, 2])
    assert (result.found(5), result.found_direct(5)) == (3, 2)
    assert (result.found(3), result.found_direct(3)) == (2, 1)
    assert result.harvest(4) == 0.5


async def test_oracle_ranks_direct_targets_before_the_neighbourhood() -> None:
    def page(label: int, *targets: str) -> dict[str, Any]:
        return {
            "label": label,
            "title": "t",
            "text": "t",
            "links": [{"to": t, "anchor": t} for t in targets],
        }

    graph = FrozenGraph(
        seed="S",
        pages={"S": page(0, "N", "Z", "D"), "N": page(1), "Z": page(0), "D": page(2)},
    )
    result = await run_policy(graph, "oracle", 4)
    assert result.visited[:3] == ["S", "D", "N"]
    assert result.labels[:3] == [0, 2, 1]


@pytest.mark.slow
async def test_every_run_leaves_a_result_file_and_a_sequence_entry(tmp_path: Path) -> None:
    from crawlviz.benchmark.results import ResultSink, RunRecord, load_records

    graph = synthetic_graph(n_pages=120, seed=3)
    sink = ResultSink(tmp_path / "results", tmp_path / "seq.json")
    for name in ("bfs", "oracle"):
        for rep in range(2):
            result = await run_policy(graph, name, 20, seed=rep)
            sink.add(RunRecord.from_result("g.json", rep, 20, result, llm_calls=3, input_tokens=9))
    records = load_records(tmp_path / "results")
    assert len(records) == 4
    first = next(r for r in records if r.policy == "oracle" and r.rep == 1)
    assert (
        len(first.sequence) == 20
        and first.valid
        and first.llm_calls == 3
        and first.input_tokens == 9
    )
    import json

    saved = json.loads((tmp_path / "seq.json").read_text())
    assert set(saved) == {f"g.json:{p}:rep{r}" for p in ("bfs", "oracle") for r in (0, 1)}
    assert saved["g.json:oracle:rep1"] == first.sequence


@pytest.mark.slow
async def test_a_page_still_being_answered_does_not_count_as_a_stall() -> None:
    """A page with a thousand links takes many LLM calls, one after the other."""
    import asyncio

    from crawlviz.benchmark.frozen_run import FrozenRun, LinkRanking, LlmActivity, RunSettings
    from crawlviz.benchmark.policies import AnchorLexical
    from crawlviz.benchmark.runner import NoLlm, rank_by_nlp_score

    answers = {"given": 0}

    class ManyCalls(AnchorLexical):
        async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
            if not answers["given"]:  # together longer than the 0.5s idle limit
                for _ in range(4):
                    await asyncio.sleep(0.25)
                    answers["given"] += 1
            return await super().score_links(links, parent)

    graph = synthetic_graph(n_pages=100, seed=1)
    run = await FrozenRun(
        graph,
        RunSettings("x", 15),
        LinkRanking(NoLlm(), ManyCalls(graph, 0), rank_by_nlp_score),
        LlmActivity(answers=lambda: answers["given"]),
    ).run()
    assert run.health.valid and len(run.visited) == 15


@pytest.mark.slow
@pytest.mark.parametrize("hanging", ["scorer", "llm"])
async def test_a_scorer_that_never_answers_is_a_stall_not_an_empty_frontier(
    hanging: str,
) -> None:
    """The run gives up on it and must not take the pages it never scored for a finished site."""
    import asyncio

    from crawlviz.benchmark.frozen_run import FrozenRun, LinkRanking, RunSettings
    from crawlviz.benchmark.policies import AnchorLexical
    from crawlviz.benchmark.runner import NoLlm, rank_by_nlp_score

    class HangingScorer(AnchorLexical):
        async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
            await asyncio.Event().wait()
            return links

    class HangingLlm(NoLlm):
        async def score_links(self, node: Node, links: list[Link]) -> list[Link]:
            await asyncio.Event().wait()
            return links

    graph = synthetic_graph(n_pages=100, seed=1)
    ranking = (
        LinkRanking(NoLlm(), HangingScorer(graph, 0), rank_by_nlp_score)
        if hanging == "scorer"
        else LinkRanking(HangingLlm(), AnchorLexical(graph, 0), rank_by_nlp_score)
    )
    run = await FrozenRun(graph, RunSettings("x", 15), ranking).run()
    assert not run.health.valid
    assert "stalled with work pending after 1 of 15 pages" in run.health.problems


@pytest.mark.slow
async def test_waiting_on_a_rate_limit_does_not_count_as_a_stall() -> None:
    import asyncio

    from crawlviz.benchmark.frozen_run import FrozenRun, LinkRanking, LlmActivity, RunSettings
    from crawlviz.benchmark.policies import AnchorLexical
    from crawlviz.benchmark.runner import NoLlm, rank_by_nlp_score

    state = {"waiting": False, "slept": False}

    class RateLimited(AnchorLexical):
        async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
            if not state["slept"]:  # one back-off longer than the 0.5s idle limit
                state["slept"] = state["waiting"] = True
                await asyncio.sleep(0.9)
                state["waiting"] = False
            return await super().score_links(links, parent)

    graph = synthetic_graph(n_pages=100, seed=1)

    def run(**llm: Any) -> Awaitable[RunResult]:
        state.update(waiting=False, slept=False)
        ranking = LinkRanking(NoLlm(), RateLimited(graph, 0), rank_by_nlp_score)
        return FrozenRun(graph, RunSettings("x", 15), ranking, LlmActivity(**llm)).run()

    stalled = await run()
    assert len(stalled.visited) < 15  # without the signal the same wait ends the run
    paused = await run(rate_limited=lambda: state["waiting"])
    assert paused.health.valid and len(paused.visited) == 15
    assert paused.rate_limit_seconds >= 0.8


@pytest.mark.slow
@pytest.mark.method_guard
async def test_a_replay_makes_exactly_the_calls_the_live_run_made(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Live run with a jittery fake LLM, then a replay-only run on the same
    # cache: same pages, same calls, nothing unrecorded. The last page's
    # scoring used to race the stop, so the replay asked for one extra answer.
    import asyncio
    import json
    import random
    from pathlib import Path

    import crawlviz.config.runtime_config as rc
    from crawlviz.benchmark.runner import run_cascade

    real = rc.default_runtime_config

    def hashing_config() -> RuntimeConfig:
        cfg = real()
        cfg.embeddings.backend = "hashing"
        cfg.scoring_cascade.low_threshold, cfg.scoring_cascade.high_threshold = -1.0, 0.9
        return cfg

    monkeypatch.setattr(rc, "default_runtime_config", hashing_config)

    class FakeLlm(ScriptedLlm):
        """The offline double with a random delay, so concurrent calls finish out of order."""

        rng = random.Random(7)

        async def send(self, context: LlmContext) -> dict[str, Any]:
            await asyncio.sleep(self.rng.random() * 0.03)
            return await super().send(context)

    graph = synthetic_graph(n_pages=200, seed=4)
    graph.topic = "diabetes insulin"
    bp = json.loads(Path("templates/isi.json").read_text())
    expansion = {**bp["expansion"], "llm_type": "groq", "llm_model": "m"}

    async def run(replay_only: bool) -> tuple[RunResult, CachedLlm]:
        llm = CachedLlm(FakeLlm(), tmp_path / "c.jsonl", scope="rep0", replay_only=replay_only)
        result = await run_cascade(
            graph,
            25,
            0,
            llm,
            bp["extraction"],
            expansion,
            bp["scoring"]["strategy"],
            ("groq", "m"),
            tmp_path / f"store-{replay_only}",
        )
        return result, llm

    live, live_llm = await run(False)
    replay, replay_llm = await run(True)
    assert live.health.valid and len(live.visited) == 25
    assert replay.visited == live.visited
    assert not replay_llm.replay_misses
    assert replay_llm.hits == live_llm.misses


def _hashing_config(monkeypatch: pytest.MonkeyPatch) -> None:
    import crawlviz.config.runtime_config as rc

    real = rc.default_runtime_config

    def patched() -> RuntimeConfig:
        cfg = real()
        cfg.embeddings.backend = "hashing"
        cfg.scoring_cascade.low_threshold, cfg.scoring_cascade.high_threshold = 0.0, 1.0
        return cfg

    monkeypatch.setattr(rc, "default_runtime_config", patched)


class _RecordingLlm:
    """Answers expansion and scoring prompts; remembers how many links each scoring call carried."""

    def __init__(self) -> None:
        self.batches: list[int] = []

    async def send(self, ctx: LlmContext) -> dict[str, Any]:
        urls = candidate_urls(ctx.get_prompt())
        if urls is None:
            return {"target": "t", "descriptions": ["diabetes insulin glucose", "pancreas care"]}
        self.batches.append(len(urls))
        return {
            "results": [
                {"url": u, "score": 50, "relevance_type": "direct", "expansions": []} for u in urls
            ]
        }


def _fan_out_graph(links: int = 130) -> FrozenGraph:
    leaves = {
        f"L{i}": {"label": 0, "title": f"L{i}", "text": "t", "links": []} for i in range(links)
    }
    seed = {
        "label": 0,
        "title": "S",
        "text": "t",
        "links": [{"to": f"L{i}", "anchor": f"leaf {i}"} for i in range(links)],
    }
    return FrozenGraph(seed="S", pages={"S": seed, **leaves}, topic="diabetes insulin")


async def _arm(
    tmp_path: Path, arm: str, llm: Any, links: int = 130, **kw: Any
) -> tuple[RunResult, CachedLlm]:
    import json
    from pathlib import Path

    from crawlviz.benchmark.runner import run_cascade

    bp = json.loads(Path("templates/isi.json").read_text())
    expansion = {**bp["expansion"], "llm_type": "groq", "llm_model": "m"}
    cached = (
        llm
        if isinstance(llm, CachedLlm)
        else CachedLlm(llm, tmp_path / f"{arm}.jsonl", scope="rep0")
    )
    result = await run_cascade(
        _fan_out_graph(links),
        4,
        0,
        cached,
        bp["extraction"],
        expansion,
        bp["scoring"]["strategy"],
        ("groq", "m"),
        tmp_path / f"s-{arm}-{id(cached)}",
        arm=arm,
        **kw,
    )
    return result, cached


@pytest.mark.slow
@pytest.mark.method_guard
async def test_llm_all_sends_every_link_in_calls_of_the_cascades_size(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from crawlviz.config import MAX_LLM_LINKS_PER_NODE

    _hashing_config(monkeypatch)
    cascade_llm, all_llm = _RecordingLlm(), _RecordingLlm()
    await _arm(tmp_path, "cascade", cascade_llm)
    result, _ = await _arm(tmp_path, "llm_all", all_llm)
    assert (
        cascade_llm.batches[0] == MAX_LLM_LINKS_PER_NODE
    )  # the cascade truncates the node's 130 links
    first_node = all_llm.batches[:3]
    assert first_node == [
        MAX_LLM_LINKS_PER_NODE,
        MAX_LLM_LINKS_PER_NODE,
        130 - 2 * MAX_LLM_LINKS_PER_NODE,
    ]
    assert result.policy == "llm_all" and result.health.valid
    assert result.thresholds["mode"] == "none"
    plain, _ = await _arm(tmp_path, "cascade", _RecordingLlm())
    assert plain.thresholds["mode"] == "percentile"
    assert (plain.thresholds["low_percentile"], plain.thresholds["high_percentile"]) == (20, 75)
    pct, _ = await _arm(tmp_path, "cascade", _RecordingLlm(), low_pct=30, high_pct=80)
    assert pct.thresholds["low_percentile"] == 30
    absolute, _ = await _arm(tmp_path, "cascade", _RecordingLlm(), low=0.3, high=0.6)
    assert absolute.thresholds["mode"] == "absolute" and absolute.thresholds["low"] == 0.3


@pytest.mark.slow
@pytest.mark.method_guard
async def test_no_llm_makes_no_scoring_call_and_reuses_the_recorded_expansion(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:

    _hashing_config(monkeypatch)
    recorder = _RecordingLlm()
    await _arm(tmp_path, "cascade", recorder)  # records the expansion under scope rep0
    replay = CachedLlm(None, tmp_path / "cascade.jsonl", scope="rep0", replay_only=True)
    result, _ = await _arm(tmp_path, "no_llm", replay)
    assert result.policy == "no_llm" and result.health.valid
    assert replay.hits == 1 and not replay.replay_misses  # the expansion, nothing else
    empty = CachedLlm(None, tmp_path / "empty.jsonl", scope="rep0", replay_only=True)
    await _arm(tmp_path, "no_llm", empty)
    assert empty.replay_misses  # an unrecorded expansion is visible, not silently an empty topic


async def test_bad_arm_or_thresholds_are_rejected(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _hashing_config(monkeypatch)
    with pytest.raises(ValueError, match="unknown arm"):
        await _arm(tmp_path, "nope", _RecordingLlm())
    with pytest.raises(ValueError, match="below"):
        await _arm(tmp_path, "cascade", _RecordingLlm(), low=0.8, high=0.3)
    with pytest.raises(ValueError, match="only apply"):
        await _arm(tmp_path, "llm_all", _RecordingLlm(), low=0.1)
    with pytest.raises(ValueError, match="low_sample"):
        await _arm(tmp_path, "llm_all", _RecordingLlm(), low_sample=0.1)
    with pytest.raises(ValueError, match="low_sample"):
        await _arm(tmp_path, "cascade", _RecordingLlm(), low_sample=1.1)
    with pytest.raises(ValueError, match="high_checked"):
        await _arm(tmp_path, "no_llm", _RecordingLlm(), high_checked=1)


async def test_the_llm_scores_the_share_of_high_links_it_is_told_to(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _hashing_config(monkeypatch)
    asked = {}
    for share in (0, 1):
        llm = _RecordingLlm()
        cached = CachedLlm(llm, tmp_path / f"share{share}.jsonl", scope="rep0")
        result, _ = await _arm(tmp_path, "cascade", cached, links=40, high_checked=share)
        assert result.health.valid
        asked[share] = llm.batches[0]
    # Many links share the lowest score, so this page has no low links to drop.
    assert 0 < asked[0] < asked[1] == 40


async def test_percentile_overrides_are_validated_and_exclusive(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _hashing_config(monkeypatch)
    with pytest.raises(ValueError, match="below high_pct"):
        await _arm(tmp_path, "cascade", _RecordingLlm(), low_pct=80, high_pct=20)
    with pytest.raises(ValueError, match="different bucketing modes"):
        await _arm(tmp_path, "cascade", _RecordingLlm(), low=0.1, low_pct=10)
    result, _ = await _arm(tmp_path, "cascade", _RecordingLlm(), low_pct=10, high_pct=90)
    assert result.health.valid


async def test_quiet_queue_chooses_among_all_arrivals_once_the_crawler_is_quiet() -> None:
    import asyncio
    from types import SimpleNamespace

    from crawlviz.benchmark.lockstep import QuietQueue

    quiet = {"now": False}
    queue = QuietQueue(lambda: quiet["now"])
    waiter = asyncio.create_task(queue.get())
    await queue.put(SimpleNamespace(priority=0.2, name="first to arrive"))
    await asyncio.sleep(0.05)
    assert not waiter.done()  # a blocked worker no longer grabs the first arrival
    await queue.put(SimpleNamespace(priority=0.9, name="best"))
    quiet["now"] = True
    assert (await asyncio.wait_for(waiter, 2)).name == "best"


async def test_absent_page_hits_are_counted_and_the_mode_decides_the_cost() -> None:
    from crawlviz.benchmark import graph as graph_module

    def build() -> FrozenGraph:
        return FrozenGraph(
            seed="A",
            pages={
                "A": {
                    "label": 0,
                    "links": [{"to": "GONE", "anchor": "gone"}, {"to": "B", "anchor": "b"}],
                },
                "B": {"label": 1, "links": [{"to": "C", "anchor": "c"}]},
                "C": {"label": 2, "links": []},
            },
        )

    assert graph_module.ABSENT_PAGE_HITS == "fail"  # the documented default
    failed = await run_policy(build(), "bfs", 3)
    assert failed.visited == ["A", "B", "C"] and failed.absent_page_hits >= 1
    assert not failed.health.valid

    graph = build()
    original = graph_module.ABSENT_PAGE_HITS
    try:
        graph_module.ABSENT_PAGE_HITS = "free"
        free = await run_policy(graph, "bfs", 3)
        graph_module.ABSENT_PAGE_HITS = "budget"
        paid = await run_policy(build(), "bfs", 3)
    finally:
        graph_module.ABSENT_PAGE_HITS = original
    assert free.visited == ["A", "B", "C"] and free.absent_page_hits == 1 and free.health.valid
    assert "GONE" in paid.visited and paid.absent_page_hits == 1 and len(paid.visited) == 3
    assert paid.labels[paid.visited.index("GONE")] == 0


async def test_every_result_carries_a_manifest(tmp_path: Path) -> None:
    import json

    from crawlviz.benchmark import synthetic_graph
    from crawlviz.benchmark.provenance import manifest
    from crawlviz.benchmark.results import RunRecord, load_records

    graph = synthetic_graph(n_pages=60, seed=1)
    path = tmp_path / "g.json"
    graph.save(path)
    data = json.loads(path.read_text())
    data["rubric_sha256"] = "abc"
    path.write_text(json.dumps(data))
    result = await run_policy(graph, "bfs", 10)
    assert result.thresholds["mode"] == "none"
    m = manifest(
        path, graph, result, budget=10, seed=2, rep=2, model="m", provider="p", prompt="TOPICAL:1"
    )
    assert set(m) == {
        "git_commit",
        "graph_sha256",
        "rubric_sha256",
        "model",
        "provider",
        "prompt_version",
        "budget",
        "thresholds",
        "seed",
        "repeat",
        "absent_page_mode",
    }
    assert m["rubric_sha256"] == "abc" and len(m["graph_sha256"]) == 64 and m["git_commit"]
    RunRecord.from_result("g.json", 2, 10, result, manifest=m).filename()
    out = tmp_path / "r"
    out.mkdir()
    (out / "x.json").write_text(
        json.dumps(RunRecord.from_result("g.json", 2, 10, result, manifest=m).to_json())
    )
    assert load_records(out)[0].manifest == m
    # a result written before manifests existed still loads
    old = RunRecord.from_result("g.json", 0, 10, result).to_json()
    del old["manifest"], old["absent_page_hits"]
    assert RunRecord.from_json(old).manifest == {}


@pytest.mark.slow  # child process imports the whole crawler: 2 s warm, over 15 s cold
def test_cli_refuses_an_ungraded_graph_before_running_anything(tmp_path: Path) -> None:
    import subprocess
    import sys

    path = tmp_path / "g.json"
    FrozenGraph(seed="a", pages={"a": {"relevant": True, "links": []}}).save(path)
    run = subprocess.run(
        [sys.executable, "-m", "crawlviz.benchmark", "--graph", str(path), "--budget", "1"],
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert run.returncode != 0 and "cannot support a graded comparison" in run.stderr


@pytest.mark.parametrize("topic", ["", "   ", "--- / ()", "\n"])
def test_a_topic_without_a_word_is_refused(topic: str) -> None:
    from crawlviz.benchmark.runner import require_topic

    with pytest.raises(ValueError, match="has no word in it"):
        require_topic(topic)


@pytest.mark.parametrize("topic", ["diabetes", "ISI (tunisia / ariana)", "école", "x"])
def test_a_topic_with_a_word_is_accepted(topic: str) -> None:
    from crawlviz.benchmark.runner import require_topic

    require_topic(topic)


def test_an_empty_topic_runs_only_when_the_caller_allows_it() -> None:
    from crawlviz.benchmark.runner import require_topic

    require_topic("", allow_empty=True)


async def test_the_cascade_refuses_a_graph_without_a_topic_before_any_call(tmp_path: Path) -> None:
    from crawlviz.benchmark.runner import run_cascade

    graph = synthetic_graph(n_pages=10, seed=1)
    assert graph.topic == ""
    with pytest.raises(ValueError, match="has no word in it"):
        await run_cascade(
            graph,
            5,
            0,
            ScriptedLlm(),  # never asked: the refusal comes first
            {},
            {},
            "balanced",
            ("groq", "m"),
            tmp_path / "space",
            allow_empty_topic=False,
        )


@pytest.mark.parametrize("asked", [None, HashingEmbeddingEngine()])
async def test_a_cascade_run_embeds_with_the_engine_it_is_given(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, asked: HashingEmbeddingEngine | None
) -> None:
    """A site in another language needs its own model; without one the settings decide."""
    from crawlviz.benchmark import runner

    class StartedError(Exception):
        pass

    def service(**settings: Any) -> None:
        raise StartedError(settings["engine"])

    monkeypatch.setattr(runner, "NLPService", service)
    with pytest.raises(StartedError) as started:
        await _arm(tmp_path, "cascade", None, engine=asked)

    assert started.value.args == (asked,)


@pytest.mark.slow
async def test_a_run_can_let_the_llm_decide_alone_and_ask_it_something_else(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from crawlviz.benchmark.frontier_choices import FrontierLog
    from crawlviz.offline.scripted_llm import ScriptedLlm

    _hashing_config(monkeypatch)
    prompts: list[str] = []

    class Listening(ScriptedLlm):
        async def send(self, context: LlmContext) -> dict[str, Any]:
            prompts.append(context.get_prompt())
            return await super().send(context)

    async def priorities(name: str, **settings: Any) -> list[dict[str, Any]]:
        records: list[dict[str, Any]] = []

        class Log(FrontierLog):
            async def _note(self, event: Any) -> None:
                records.extend(event.records)

        await _arm(tmp_path / name, "llm_all", Listening(), extra_components=[Log()], **settings)
        return records

    alone = await priorities("alone", llm_weight=1.0, scoring_task="TASK:\nFind the way.")
    assert all("Find the way." in prompt for prompt in prompts if "CANDIDATES" in prompt)
    # Every link hangs off the start page, so the order is the LLM's own.
    by_score = sorted(alone, key=lambda record: record["score"])
    assert [r["priority"] for r in by_score] == sorted(r["priority"] for r in alone)
    blended = await priorities("blended")
    assert [r["priority"] for r in blended] != [r["priority"] for r in alone]
