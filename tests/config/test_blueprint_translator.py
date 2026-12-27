"""Unit tests for src/crawlviz/config/blueprint_translator.py.

Covers the validation/defaulting logic directly responsible for two bugs
found in this codebase's audit: `priority_strategy` being silently
dropped (fixed by sourcing ALLOWED_PRIORITY_STRATEGIES from
priority.strategy.STRATEGY_REGISTRY instead of a hand-copied set), and
the general "required key missing / invalid enum value" validation path.
"""

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from crawlviz.config.blueprint_rules import BlueprintValidationError
from crawlviz.config.blueprint_schema import (
    ALLOWED_EXPORT_TYPES,
    ALLOWED_PRIORITY_STRATEGIES,
    ALLOWED_STRATEGIES,
    REQUIRED_STOP_CONDITIONS,
)
from crawlviz.config.blueprint_translator import translate_blueprint

BLUEPRINT_UI_SCHEMA = (
    Path(__file__).resolve().parents[2] / "src/crawlviz/api/blueprint_ui_schema.json"
)


def base_user_input() -> dict[str, Any]:
    """A minimal, valid, manual-mode user_input dict. Tests mutate a deep
    copy of this rather than re-declaring the whole shape each time.
    """
    return {
        "blueprint_id": "test_bp",
        "id": "run_1",
        "target_topic": "test topic",
        "seeds": [{"url": "https://example.com/a", "domain": "https://example.com"}],
        "domains": {"example": {"base_url": "https://example.com", "link_selector": "//a"}},
        "scoring": {
            "strategy": "TOPICAL",
            "params": {"scoring_type": "openrouter", "model_information": "gpt"},
        },
        "expansion": {
            "style": "rich",
            "num_descriptions": 5,
            "llm_type": "openrouter",
            "llm_model": "gpt",
        },
        "stop_conditions": {
            "max_nodes": 10,
            "max_depth": 2,
            "max_duration": 100,
            "no_progress_timeout": 100,
            "stop_url": "",
        },
    }


def manual_fields() -> dict[str, Any]:
    return {
        "title": {
            "selector": "//h1",
            "type": "scalar",
            "transform": [],
            "export_type": "text",
        }
    }


def translate(
    user_input: dict[str, Any] | None = None, fields: dict[str, Any] | None = None
) -> dict[str, Any]:
    return translate_blueprint(
        user_input=user_input if user_input is not None else base_user_input(),
        manual_fields=fields if fields is not None else manual_fields(),
        extraction_mode="manual",
    )


class TestPriorityStrategy:
    """The bug this session fixed: priority_strategy was silently
    dropped by the translator even though core.Crawler reads it.
    """

    def test_explicit_value_passes_through(self) -> None:
        ui = base_user_input()
        ui["stop_conditions"]["priority_strategy"] = "exploration"
        result = translate(ui)
        assert result["stop_conditions"]["priority_strategy"] == "exploration"

    def test_omitted_is_left_for_the_crawler_to_resolve_from_config(self) -> None:
        ui = base_user_input()
        assert "priority_strategy" not in ui["stop_conditions"]
        result = translate(ui)
        assert "priority_strategy" not in result["stop_conditions"]

    def test_invalid_value_rejected(self) -> None:
        ui = base_user_input()
        ui["stop_conditions"]["priority_strategy"] = "not_a_real_strategy"
        with pytest.raises(BlueprintValidationError, match="Unknown priority_strategy"):
            translate(ui)

    def test_allowed_set_matches_strategy_registry(self) -> None:
        # Guards against the exact bug class: this set must be *sourced
        # from*, not hand-copied from, priority.strategy.STRATEGY_REGISTRY.
        from crawlviz.priority.strategy import STRATEGY_REGISTRY

        assert ALLOWED_PRIORITY_STRATEGIES == frozenset(STRATEGY_REGISTRY)

    @pytest.mark.parametrize("strategy", sorted(ALLOWED_PRIORITY_STRATEGIES))
    def test_every_registered_strategy_is_accepted(self, strategy: str) -> None:
        ui = base_user_input()
        ui["stop_conditions"]["priority_strategy"] = strategy
        result = translate(ui)
        assert result["stop_conditions"]["priority_strategy"] == strategy


class TestScoringStrategy:
    def test_valid_strategy_passes_through(self) -> None:
        ui = base_user_input()
        ui["scoring"]["strategy"] = "PATHFINDING"
        result = translate(ui)
        assert result["scoring"]["strategy"] == "PATHFINDING"

    def test_invalid_strategy_rejected(self) -> None:
        ui = base_user_input()
        ui["scoring"]["strategy"] = "NOT_A_REAL_STRATEGY"
        with pytest.raises(BlueprintValidationError, match="Unknown strategy"):
            translate(ui)

    @pytest.mark.parametrize("strategy", sorted(ALLOWED_STRATEGIES))
    def test_every_allowed_strategy_is_accepted(self, strategy: str) -> None:
        ui = base_user_input()
        ui["scoring"]["strategy"] = strategy
        result = translate(ui)
        assert result["scoring"]["strategy"] == strategy


class TestRequiredTopLevelFields:
    @pytest.mark.parametrize(
        "missing_key",
        [
            "blueprint_id",
            "id",
            "target_topic",
            "seeds",
            "domains",
            "scoring",
            "expansion",
            "stop_conditions",
        ],
    )
    def test_missing_required_key_rejected(self, missing_key: str) -> None:
        ui = base_user_input()
        del ui[missing_key]
        with pytest.raises(BlueprintValidationError):
            translate(ui)


class TestStopConditions:
    def test_only_no_progress_timeout_is_required(self) -> None:
        ui = base_user_input()
        del ui["stop_conditions"]["no_progress_timeout"]
        with pytest.raises(BlueprintValidationError, match="stop_conditions is missing"):
            translate(ui)

    @pytest.mark.parametrize(
        "optional_key", ["max_nodes", "max_depth", "max_duration", "stop_url", "priority_strategy"]
    )
    def test_an_omitted_optional_stop_condition_is_left_to_the_crawler(
        self, optional_key: str
    ) -> None:
        # The crawler fills schema defaults and resolves the priority strategy from config,
        # so the translator must not write a default of its own.
        ui = base_user_input()
        ui["stop_conditions"].pop(optional_key, None)

        result = translate(ui)

        assert optional_key not in result["stop_conditions"]

    def test_the_ui_schema_requires_what_the_model_requires(self) -> None:
        ui_schema = json.loads(BLUEPRINT_UI_SCHEMA.read_text())
        required = ui_schema["properties"]["stop_conditions"]["required"]

        assert sorted(required) == sorted(REQUIRED_STOP_CONDITIONS)


class TestManualFieldExportType:
    @pytest.mark.parametrize("export_type", sorted(ALLOWED_EXPORT_TYPES))
    def test_every_allowed_export_type_accepted(self, export_type: str) -> None:
        fields = {
            "f": {"selector": "//x", "type": "scalar", "transform": [], "export_type": export_type}
        }
        result = translate(fields=fields)
        assert result["extraction"]["fields"]["f"]["export_type"] == export_type

    def test_invalid_export_type_rejected(self) -> None:
        fields = {
            "f": {"selector": "//x", "type": "scalar", "transform": [], "export_type": "not_a_type"}
        }
        with pytest.raises(BlueprintValidationError):
            translate(fields=fields)


class TestBlueprintStructureIsPreserved:
    def test_full_translation_produces_expected_top_level_keys(self) -> None:
        result = translate()
        for key in (
            "blueprint_id",
            "id",
            "target_topic",
            "seeds",
            "domains",
            "scoring",
            "expansion",
            "extraction",
            "stop_conditions",
        ):
            assert key in result

    def test_does_not_mutate_input_user_input(self) -> None:
        ui = base_user_input()
        ui_copy = copy.deepcopy(ui)
        translate(ui)
        assert ui == ui_copy
