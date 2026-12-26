"""Unit tests for src/crawlviz/scoring/results_mapper.py -- pure logic, no I/O,
responsible for defensively parsing LLM JSON output onto Link objects.
"""

from crawlviz.nlp import SpaceBootstrapper
from unittest.mock import MagicMock
from typing import Any
from collections.abc import Awaitable, Callable
import asyncio
from crawlviz.shared import Link
from crawlviz.scoring import ResultMapper
from crawlviz.scoring import ScoringService


def link_to(url: str, score: int | None = None) -> Link:
    link = Link(url=url, anchor="", context="")
    link.score = score
    return link


class TestMapResults:
    def test_applies_matching_entries(self) -> None:
        links = [link_to("https://a.com/page"), link_to("https://b.com/page")]
        results = {
            "https://a.com/page": {"score": 85, "relevance_type": "direct", "expansions": ["x"]},
            "https://b.com/page": {"score": 10, "relevance_type": "irrelevant", "expansions": []},
        }
        mapped = ResultMapper().map_results(results, links)
        assert mapped[0].score == 85
        assert mapped[0].relevance_type == "direct"
        assert mapped[0].expansions == ["x"]
        assert mapped[1].score == 10
        assert mapped[1].relevance_type == "irrelevant"

    def test_a_link_the_llm_skipped_stays_unjudged(self) -> None:
        # `results` must be a *non-empty* dict that simply lacks this
        # link's URL -- an empty dict short-circuits the whole method
        # before any per-link default logic runs (see the falsy-results
        # test below), so this needs a populated dict to actually
        # exercise the per-missing-link default path.
        links = [link_to("https://missing.com/page"), link_to("https://present.com/page")]
        results = {
            "https://present.com/page": {"score": 10, "relevance_type": "direct", "expansions": []}
        }
        mapped = ResultMapper().map_results(results, links)
        assert mapped[0].score is None
        assert mapped[0].relevance_type == link_to("https://new.com/page").relevance_type
        assert mapped[0].expansions == []

    def test_missing_link_preserves_existing_nonzero_score(self) -> None:
        # A verdict from an earlier attempt outlives an answer that skips the link.
        links = [link_to("https://missing.com/page", score=42), link_to("https://present.com/page")]
        results = {
            "https://present.com/page": {"score": 10, "relevance_type": "direct", "expansions": []}
        }
        mapped = ResultMapper().map_results(results, links)
        assert mapped[0].score == 42

    def test_empty_results_dict_returns_links_unmodified_object(self) -> None:
        links = [link_to("https://a.com/page", score=7)]
        result = ResultMapper().map_results({}, links)
        assert result is links
        # {} is falsy -> hits the early `if not results` return, so the
        # link is untouched entirely (not even the per-link default path).
        assert result[0].score == 7

    def test_non_dict_results_returns_links_untouched(self) -> None:
        links = [link_to("https://a.com/page", score=99)]
        result = ResultMapper().map_results(None, links)
        assert result is links
        assert result[0].score == 99  # never touched at all -- early return

    def test_no_mutation_when_results_falsy_vs_default_when_empty_dict(self) -> None:
        # `None`/falsy results short-circuits entirely (link untouched);
        # an empty dict `{}` is still falsy too, so it also short-circuits.
        # Confirm both behave identically (both hit `if not results`).
        links_a = [link_to("https://a.com/page")]
        links_b = [link_to("https://a.com/page")]
        ResultMapper().map_results(None, links_a)
        ResultMapper().map_results({}, links_b)
        assert links_a[0].relevance_type is None
        assert links_b[0].relevance_type is None


class TestMapPartial:
    def test_only_touches_links_present_in_results(self) -> None:
        links = [link_to("https://a.com/page", score=1), link_to("https://b.com/page", score=2)]
        results = {
            "https://a.com/page": {"score": 99, "relevance_type": "direct", "expansions": []}
        }
        mapped = ResultMapper().map_partial(results, links)
        assert mapped[0].score == 99
        assert mapped[1].score == 2  # untouched, unlike map_results' "safe default" behavior

    def test_falsy_results_leaves_links_untouched(self) -> None:
        links = [link_to("https://a.com/page", score=5)]
        mapped = ResultMapper().map_partial({}, links)
        assert mapped[0].score == 5


class TestParseScore:
    def test_valid_int_within_range(self) -> None:
        assert ResultMapper()._parse_score(50) == 50

    def test_clamps_above_100(self) -> None:
        assert ResultMapper()._parse_score(500) == 100

    def test_clamps_below_0(self) -> None:
        assert ResultMapper()._parse_score(-20) == 0

    def test_numeric_string_coerced(self) -> None:
        assert ResultMapper()._parse_score("77") == 77

    def test_float_string_rejected_gracefully(self) -> None:
        # int("77.5") raises ValueError -- should degrade to 0, not crash.
        assert ResultMapper()._parse_score("77.5") == 0

    def test_none_defaults_to_zero(self) -> None:
        assert ResultMapper()._parse_score(None) == 0

    def test_garbage_string_defaults_to_zero(self) -> None:
        assert ResultMapper()._parse_score("not a number") == 0

    def test_dict_defaults_to_zero(self) -> None:
        assert ResultMapper()._parse_score({"nested": "json"}) == 0


class TestParseRelevanceType:
    def test_valid_lowercase(self) -> None:
        assert ResultMapper()._parse_relevance_type("direct") == "direct"

    def test_valid_uppercase_normalized(self) -> None:
        assert ResultMapper()._parse_relevance_type("DIRECT") == "direct"

    def test_invalid_value_becomes_ambiguous(self) -> None:
        assert ResultMapper()._parse_relevance_type("made_up_type") == "ambiguous"

    def test_non_string_becomes_ambiguous(self) -> None:
        assert ResultMapper()._parse_relevance_type(None) == "ambiguous"
        assert ResultMapper()._parse_relevance_type(42) == "ambiguous"

    def test_all_valid_types_accepted(self) -> None:
        for t in ResultMapper.VALID_RELEVANCE_TYPES:
            assert ResultMapper()._parse_relevance_type(t) == t


class TestParseExpansions:
    def test_valid_list_of_strings(self) -> None:
        assert ResultMapper()._parse_expansions(["a", "b"]) == ["a", "b"]

    def test_strips_whitespace(self) -> None:
        assert ResultMapper()._parse_expansions(["  a  ", "b\n"]) == ["a", "b"]

    def test_drops_empty_and_whitespace_only_strings(self) -> None:
        assert ResultMapper()._parse_expansions(["a", "", "   ", "b"]) == ["a", "b"]

    def test_drops_non_string_items(self) -> None:
        assert ResultMapper()._parse_expansions(["a", 5, None, {"x": 1}, "b"]) == ["a", "b"]

    def test_non_list_input_returns_empty(self) -> None:
        assert ResultMapper()._parse_expansions("not a list") == []
        assert ResultMapper()._parse_expansions(None) == []
        assert ResultMapper()._parse_expansions({"a": 1}) == []


# ---- ScoringService: URL prefix trimming + response normalization ----


def test_common_url_prefix_stops_at_path_boundary() -> None:
    links = [
        Link(url=f"https://h.org/wiki/{n}", anchor="", context="") for n in ("Insulin", "Insight")
    ]
    assert ScoringService.common_url_prefix(links) == "https://h.org/wiki/"
    assert ScoringService.common_url_prefix(links[:1]) == ""


def test_list_response_with_shortened_urls_maps_back_onto_links() -> None:
    prefix = "https://h.org/wiki/"
    links = [
        Link(url=prefix + "A", anchor="", context=""),
        Link(url=prefix + "B", anchor="", context=""),
    ]
    raw = {"results": [{"url": "A", "score": 90, "relevance_type": "direct", "expansions": ["x"]}]}
    restored = ScoringService._restore_urls(raw, prefix)
    ResultMapper().map_results(restored, links)
    assert (links[0].score, links[0].relevance_type) == (90, "direct")
    assert links[1].score is None  # LLM skipped it


def test_dict_shaped_response_still_supported() -> None:
    raw = {"results": {"https://a.com/page": {"score": 33}}}
    assert ScoringService._restore_urls(raw, "") == {"https://a.com/page": {"score": 33}}


# ---- typed outcomes (P1.7) ----


class TestOutcomes:
    def test_counts_scored_missing_and_malformed(self) -> None:
        links = [
            link_to("https://a.com/page"),
            link_to("https://b.com/page"),
            link_to("https://c.com/page"),
        ]
        mapper = ResultMapper()
        mapper.map_results(
            {"https://a.com/page": {"score": 5}, "https://b.com/page": "junk"}, links
        )
        assert mapper.outcomes == {"scored": 1, "malformed_entry": 1, "missing": 1}
        assert links[1].relevance_type == "ambiguous"
        assert links[1].score is None

    def test_non_dict_response_is_counted(self) -> None:
        mapper = ResultMapper()
        mapper.map_results(None, [link_to("https://a.com/page")])
        mapper.map_results(["x"], [link_to("https://a.com/page")])
        assert mapper.outcomes["malformed_response"] == 2

    def test_map_partial_survives_non_dict_entry(self) -> None:
        links = [link_to("https://a.com/page")]
        mapper = ResultMapper()
        mapper.map_partial({"https://a.com/page": 7}, links)
        assert mapper.outcomes["malformed_entry"] == 1


class TestExpansionContract:
    def _bootstrapper(self, send: Callable[[object], Awaitable[object]]) -> SpaceBootstrapper:
        bootstrapper = SpaceBootstrapper(
            "bp", MagicMock(), MagicMock(send=send), {"llm_type": "t", "llm_model": "m"}
        )
        bootstrapper.prompt_builder = MagicMock(build=MagicMock(return_value="p"))
        return bootstrapper

    def test_junk_and_exceptions_yield_empty_seeds(self) -> None:
        async def junk(_: object) -> str:
            return "oops"

        async def boom(_: object) -> None:
            raise RuntimeError("down")

        for send, key in ((junk, "malformed_response"), (boom, "request_failed")):
            bootstrapper = self._bootstrapper(send)
            assert asyncio.run(bootstrapper.create_expansions("t", {})) == {"descriptions": []}
            assert bootstrapper.outcomes[key] == 1

    def test_valid_descriptions_are_cleaned(self) -> None:
        async def ok(_: object) -> dict[str, Any]:
            return {"descriptions": [" a ", 3, "", "b"]}

        bootstrapper = self._bootstrapper(ok)
        assert asyncio.run(bootstrapper.create_expansions("t", {})) == {"descriptions": ["a", "b"]}


def test_expansions_are_capped_in_number_and_length() -> None:
    """Page text can steer the LLM, so what it writes about one link stays small."""
    link = link_to("https://a.com/page")
    entry = {"score": 5, "relevance_type": "direct", "expansions": ["x" * 5000] * 50}
    ResultMapper().map_results({link.url: entry}, [link])
    assert [len(text) for text in link.expansions] == [300] * 4
