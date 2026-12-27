"""The per-crawl LLM call cap: counting, and what the scoring pipeline does at the cap."""

import logging
from typing import Any, cast

import pytest

from crawlviz.llm import CallBudget
from crawlviz.scoring import ScoreStage
from crawlviz.shared import Link
from tests.stage_settings import FIXED_CUTS


def scored(score: float, name: str = "x") -> Link:
    link = Link(url=f"/{name}", anchor=name, context="")
    link._nlp_score = score
    return link


def pipeline(budget: CallBudget | None, batch: int | None = None) -> ScoreStage:
    unused = cast(Any, None)  # the call cap asks neither scorer and tells nobody
    return ScoreStage(
        unused,
        unused,
        unused,
        low_threshold=0.2,
        high_threshold=0.75,
        high_score_llm_fraction=0.3,
        low_score_sample_fraction=0.0,
        high_score_random_fraction=0.0,
        call_budget=budget,
        **{**FIXED_CUTS, "llm_batch_size": batch},
    )


def test_no_limit_counts_every_call_and_refuses_none() -> None:
    budget = CallBudget(None)
    assert budget.take(5) == 5
    assert budget.take(3) == 3
    assert (budget.used, budget.refused, budget.exhausted) == (8, 0, False)


def test_limit_grants_only_what_is_left_and_counts_the_rest() -> None:
    budget = CallBudget(10)
    assert budget.take(7) == 7
    assert budget.take(5) == 3
    assert (budget.used, budget.refused) == (10, 2)
    assert budget.exhausted
    assert budget.take(1) == 0


def test_warns_once_when_the_cap_is_first_reached(caplog: pytest.LogCaptureFixture) -> None:
    budget = CallBudget(1)
    with caplog.at_level(logging.WARNING, logger="crawlviz.llm.call_budget"):
        budget.take(1)
        budget.take(1)
        budget.take(1)
    assert sum("budget of 1 reached" in r.message for r in caplog.records) == 1


def test_snapshot_reports_the_numbers() -> None:
    budget = CallBudget(2)
    budget.take(3)
    assert budget.snapshot() == {"limit": 2, "used": 2, "refused": 1, "exhausted": True}


def test_a_token_cap_refuses_calls_once_charged_tokens_reach_it(
    caplog: pytest.LogCaptureFixture,
) -> None:
    budget = CallBudget(None, max_tokens=100)
    assert budget.take(2) == 2
    budget.charge(60, 30, None)
    assert not budget.exhausted
    budget.charge(10, 0, None)
    with caplog.at_level(logging.WARNING, logger="crawlviz.llm.call_budget"):
        assert budget.take(3) == 0
    assert (budget.tokens_used, budget.used, budget.refused) == (100, 2, 3)
    assert budget.exhausted
    assert "token budget of 100 reached" in caplog.text


def test_a_cost_cap_counts_only_priced_calls(caplog: pytest.LogCaptureFixture) -> None:
    budget = CallBudget(10, max_cost_usd=0.5)
    budget.charge(1000, 1000, None)
    assert budget.take(1) == 1
    budget.charge(10, 10, 0.5)
    with caplog.at_level(logging.WARNING, logger="crawlviz.llm.call_budget"):
        assert budget.take(1) == 0
    assert "estimated cost budget of 0.5 USD reached" in caplog.text
    assert budget.snapshot() == {"limit": 10, "used": 1, "refused": 1, "exhausted": True}


@pytest.mark.parametrize("caps", [{"limit": -1}, {"max_tokens": -1}, {"max_cost_usd": -0.1}])
def test_a_negative_cap_is_refused(caps: dict[str, Any]) -> None:
    with pytest.raises(ValueError, match="must not be negative"):
        CallBudget(caps.pop("limit", None), **caps)


def test_no_budget_leaves_the_bucketing_untouched() -> None:
    p = pipeline(None)
    sampled, skip = [scored(0.9, "a"), scored(0.5, "b")], [scored(0.95, "c")]
    assert p._take_llm_calls(sampled, skip) == (sampled, skip)


def test_budget_keeps_the_best_ranked_links_and_trusts_the_rest() -> None:
    p = pipeline(CallBudget(1), batch=2)  # one call of two links
    sampled = [scored(0.4, "low"), scored(0.9, "best"), scored(0.6, "mid")]
    kept, moved = p._take_llm_calls(sampled, [scored(0.99, "trusted")])
    assert [link.anchor for link in kept] == ["best", "mid"]
    assert [link.anchor for link in moved] == ["trusted", "low"]


def test_budget_of_zero_calls_sends_nothing_to_the_llm() -> None:
    p = pipeline(CallBudget(0))
    kept, moved = p._take_llm_calls([scored(0.5, "a")], [])
    assert kept == []
    assert [link.anchor for link in moved] == ["a"]


@pytest.mark.parametrize("links,batch,calls", [(5, 2, 3), (4, 2, 2), (1, None, 1)])
def test_a_batched_node_draws_one_call_per_batch(links: int, batch: int | None, calls: int) -> None:
    budget = CallBudget(None)
    p = pipeline(budget, batch=batch)
    p._take_llm_calls([scored(0.5, str(i)) for i in range(links)], [])
    assert budget.used == calls
