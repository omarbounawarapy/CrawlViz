"""Unit tests for priority/strategy.py.

These are pure functions with no I/O, which makes them the cheapest and
highest-value place to start a test suite -- and, per the engineering
audit, the module where several of this session's earlier bugs actually
lived (the priority_strategy/scoring_strategy naming conflation this
suite guards against by testing each strategy's actual weighting, not
just that it runs).
"""

from collections.abc import Callable

import pytest

from crawlviz.crawl import EventBroker
from crawlviz.priority import PrioritizeStage, PriorityConfig
from crawlviz.priority.strategy import (
    STRATEGY_REGISTRY,
    aggressive,
    balanced,
    exploration,
    get_strategy,
    register_strategy,
)
from crawlviz.shared import Domain, Link, Node

PriorityStrategy = Callable[..., float]


def link_with(nlp_vector: dict[str, float] | None = None, score: int | None = None) -> Link:
    link = Link(url="http://x.test/a", anchor="", context="")
    link.nlp_vector = nlp_vector or {}
    link.score = score
    return link


def node_at(depth: int = 0) -> Node:
    node = Node(1, url="http://x.test/", domain=Domain("x", "http://x.test", "//a"))
    node.depth = depth
    return node


class TestGetStrategy:
    def test_resolves_known_strategies(self) -> None:
        for name in ("aggressive", "balanced", "exploration"):
            assert get_strategy(name) is STRATEGY_REGISTRY[name]

    def test_unknown_strategy_raises(self) -> None:
        with pytest.raises(ValueError, match="Unknown priority strategy"):
            get_strategy("not_a_real_strategy")

    def test_error_message_lists_registered_strategies(self) -> None:
        with pytest.raises(ValueError) as exc_info:
            get_strategy("nope")
        assert "aggressive" in str(exc_info.value)
        assert "balanced" in str(exc_info.value)
        assert "exploration" in str(exc_info.value)


class TestRegisterStrategy:
    def test_registers_and_resolves_custom_strategy(self) -> None:
        def custom(node: Node, link: Link, nlp_bias: float, llm_bias: float) -> float:
            return 42.0

        register_strategy("custom_test_strategy", custom)
        try:
            assert get_strategy("custom_test_strategy") is custom
        finally:
            del STRATEGY_REGISTRY["custom_test_strategy"]


class TestStrategiesShareContract:
    """All three strategies must satisfy the same signature and basic
    output contract, regardless of their internal weighting -- this is
    what lets PrioritizeStage call `self.strategy(node, link, nlp_bias,
    llm_bias)` without caring which one was configured.
    """

    @pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
    def test_returns_non_negative_float(self, strategy: PriorityStrategy) -> None:
        node = node_at(depth=0)
        link = link_with(nlp_vector={}, score=None)
        result = strategy(node, link, nlp_bias=0.5, llm_bias=0.5)
        assert isinstance(result, float)
        assert result >= 0.0

    @pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
    def test_never_negative_even_with_heavy_depth_penalty(self, strategy: PriorityStrategy) -> None:
        node = node_at(depth=1000)
        link = link_with(nlp_vector={}, score=None)
        result = strategy(node, link, nlp_bias=1.0, llm_bias=1.0)
        assert result >= 0.0

    @pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
    def test_missing_nlp_vector_keys_default_to_zero(self, strategy: PriorityStrategy) -> None:
        node = node_at(depth=0)
        link_empty = link_with(nlp_vector={}, score=50)
        link_none = link_with(nlp_vector=None, score=50)
        # Should not raise, and should treat missing == explicit 0.0.
        assert strategy(node, link_empty, 0.5, 0.5) == strategy(node, link_none, 0.5, 0.5)

    @pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
    def test_missing_llm_score_defaults_to_zero(self, strategy: PriorityStrategy) -> None:
        node = node_at(depth=0)
        link = link_with(nlp_vector={"target_similarity": 0.5}, score=None)
        # llm contribution should be exactly 0 when score is None.
        result_with_none = strategy(node, link, nlp_bias=0.0, llm_bias=1.0)
        assert result_with_none == 0.0

    @pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
    def test_deeper_node_scores_lower_or_equal(self, strategy: PriorityStrategy) -> None:
        """Every strategy applies *some* depth penalty -- a deeper node
        with identical link signals should never score higher than a
        shallow one.
        """
        link = link_with(
            nlp_vector={
                "target_similarity": 0.8,
                "novelty_injection": 0.8,
                "coverage_gap": 0.8,
                "contextual_consistency": 0.8,
                "cluster_distance": 0.8,
                "semantic_delta": 0.8,
                "lexical_overlap": 0.8,
            },
            score=80,
        )
        shallow = strategy(node_at(depth=0), link, nlp_bias=1.0, llm_bias=1.0)
        deep = strategy(node_at(depth=10), link, nlp_bias=1.0, llm_bias=1.0)
        assert deep <= shallow


class TestAggressiveWeighting:
    """Aggressive should weight target_similarity heaviest and punish
    depth harder than balanced/exploration -- this is the actual design
    intent documented in the module, not just "it returns a number".
    """

    def test_target_similarity_dominates(self) -> None:
        node = node_at(depth=0)
        high_target = link_with(nlp_vector={"target_similarity": 1.0}, score=None)
        high_novelty = link_with(nlp_vector={"novelty_injection": 1.0}, score=None)
        assert aggressive(node, high_target, 1.0, 0.0) > aggressive(node, high_novelty, 1.0, 0.0)

    def test_depth_penalty_harsher_than_exploration(self) -> None:
        link = link_with(nlp_vector={"target_similarity": 0.5}, score=None)
        shallow = node_at(depth=0)
        deep = node_at(depth=5)

        aggressive_drop = aggressive(shallow, link, 1.0, 0.0) - aggressive(deep, link, 1.0, 0.0)
        exploration_drop = exploration(shallow, link, 1.0, 0.0) - exploration(deep, link, 1.0, 0.0)

        assert aggressive_drop > exploration_drop


class TestExplorationWeighting:
    def test_favors_novelty_and_cluster_distance_over_target_similarity(self) -> None:
        node = node_at(depth=0)
        novel = link_with(
            nlp_vector={"novelty_injection": 1.0, "cluster_distance": 1.0}, score=None
        )
        on_target = link_with(nlp_vector={"target_similarity": 1.0}, score=None)
        assert exploration(node, novel, 1.0, 0.0) > exploration(node, on_target, 1.0, 0.0)

    def test_default_bias_favors_nlp_over_llm(self) -> None:
        # exploration's own defaults (nlp_bias=0.85, llm_bias=0.15) should
        # make a strong LLM score matter much less than strong NLP signals.
        node = node_at(depth=0)
        strong_llm_only = link_with(nlp_vector={}, score=100)
        strong_nlp_only = link_with(
            nlp_vector={"novelty_injection": 1.0, "cluster_distance": 1.0}, score=None
        )
        assert exploration(node, strong_nlp_only) > exploration(node, strong_llm_only)


class TestBalancedWeighting:
    def test_uses_five_nlp_signals(self) -> None:
        # balanced is documented to spread weight across five signals;
        # confirm each one actually contributes (i.e. isn't dead weight).
        node = node_at(depth=0)
        baseline = balanced(node, link_with(nlp_vector={}, score=None), 1.0, 0.0)
        for key in (
            "target_similarity",
            "novelty_injection",
            "coverage_gap",
            "contextual_consistency",
            "lexical_overlap",
        ):
            bumped = balanced(node, link_with(nlp_vector={key: 1.0}, score=None), 1.0, 0.0)
            assert bumped > baseline, f"{key} did not contribute to balanced's score"


class TestPipelinePriorityScale:
    """PrioritizeStage ranks LLM-scored and trusted links on one scale."""

    @staticmethod
    def _pipe() -> PrioritizeStage:
        return PrioritizeStage(
            EventBroker(), PriorityConfig(), strategy_name="balanced", max_concurrency=1
        )

    @staticmethod
    def _link(score: int | None) -> Link:
        return link_with(nlp_vector={"target_similarity": 0.6}, score=score)

    def test_zero_llm_score_takes_the_llm_branch(self) -> None:
        pipe = self._pipe()
        zero, trusted = self._link(0), self._link(None)
        r0, rt = pipe.compute_priorities(node_at(depth=0), [zero, trusted])
        # zero LLM score is scored (llm term 0, nlp weight 0.6), not treated as trusted (nlp weight 1)
        assert r0["priority"] < rt["priority"]

    def test_equal_signals_give_comparable_priorities(self) -> None:
        pipe = self._pipe()
        high_llm, trusted = self._link(60), self._link(None)
        a, b = pipe.compute_priorities(node_at(depth=0), [high_llm, trusted])
        assert 0.0 <= a["priority"] <= 1.0 and 0.0 <= b["priority"] <= 1.0
        assert abs(a["priority"] - b["priority"]) < 0.5


ALL_FEATURES = (
    "target_similarity",
    "novelty_injection",
    "coverage_gap",
    "contextual_consistency",
    "lexical_overlap",
    "cluster_distance",
    "semantic_delta",
)


def _uniform_link(evidence: float, score: int | None) -> Link:
    return link_with(nlp_vector=dict.fromkeys(ALL_FEATURES, evidence), score=score)


@pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
@pytest.mark.parametrize("depth", [0, 3, 10, 30, 50, 100])
def test_links_keep_their_order_at_any_depth(strategy: PriorityStrategy, depth: int) -> None:
    node = node_at(depth)
    good, fair, poor = (_uniform_link(e, s) for e, s in ((0.6, 100), (0.4, 60), (0.3, 5)))
    assert strategy(node, good, 0.6, 0.4) > strategy(node, fair, 0.6, 0.4)
    assert strategy(node, fair, 0.6, 0.4) > strategy(node, poor, 0.6, 0.4) > 0


@pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
@pytest.mark.parametrize("depth", [0, 7])
def test_a_trusted_link_and_a_scored_link_share_one_scale(
    strategy: PriorityStrategy, depth: int
) -> None:
    """Equal evidence gives equal priority, whether or not the LLM was asked."""
    node = node_at(depth)
    trusted = strategy(node, _uniform_link(0.7, None), 1, 0)
    scored = strategy(node, _uniform_link(0.7, 70), 0.6, 0.4)
    assert trusted == pytest.approx(scored)
    assert strategy(node_at(0), _uniform_link(1.0, 100), 0.6, 0.4) == pytest.approx(1.0)


def test_weights_that_are_all_zero_leave_the_llm_score() -> None:
    only_llm = get_strategy("balanced", {"target_similarity": 0.0})
    assert only_llm(node_at(0), _uniform_link(0.9, 50), 0.6, 0.4) == pytest.approx(0.2)


@pytest.mark.parametrize("strategy", [aggressive, balanced, exploration])
def test_a_feature_beyond_its_scale_counts_as_its_end(strategy: PriorityStrategy) -> None:
    """Cosine distances reach 2 and similarities -1, but every weight assumes 0 to 1."""
    beyond = {**dict.fromkeys(ALL_FEATURES, 0.5), "semantic_delta": 1.6, "target_similarity": -0.4}
    at_the_end = {**beyond, "semantic_delta": 1.0, "target_similarity": 0.0}
    node = node_at(2)
    assert strategy(node, link_with(nlp_vector=beyond, score=None), 1, 0) == strategy(
        node, link_with(nlp_vector=at_the_end, score=None), 1, 0
    )
