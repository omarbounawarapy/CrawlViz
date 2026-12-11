"""
blueprint_translator.py
-----------------------
BlueprintTranslator converts user input (plus an optional extraction profile
or manual field definitions) into a valid, structure-preserving blueprint dict.

Constraints:
    - Blueprint structure is never modified; only values are substituted.
    - Only ALLOWED_STRATEGIES are accepted.
    - Only ALLOWED_TRANSFORMS are accepted.
    - Only ALLOWED_EXPORT_TYPES are accepted.
    - Profile mode resolves selectors/transforms automatically.
    - Manual mode requires all field attributes to be supplied explicitly.
"""

from __future__ import annotations

import copy
import json
from typing import Any

import pydantic

from crawlviz.config.blueprint_rules import (
    BlueprintValidationError,
    build_field,
    validate_field_dict,
    validate_priority_strategy,
    validate_strategy,
    validate_transform_pipeline,
)
from crawlviz.config.blueprint_schema import Blueprint
from crawlviz.config.extraction_profiles import ProfileError, resolve_profile_fields
from crawlviz.priority import DEFAULT_PRIORITY_STRATEGY


class BlueprintTranslator:
    """Converts user input plus an optional profile or manual fields into
    a valid blueprint.

    Args:
        user_input: Top-level blueprint fields supplied by the user.
            Required keys: blueprint_id, id, target_topic, seeds, domains,
            scoring, expansion, stop_conditions. If an 'extraction' key is
            present it is ignored in favor of the resolved extraction section.
        selected_profile: A profile_id string (e.g. "wikimd_standard").
            Required when `extraction_mode` is "profile".
        manual_fields: Mapping of field_name to field definition dict.
            Required when `extraction_mode` is "manual".
        extraction_mode: Either "profile" or "manual".
        profile_field_checklist: When set, restricts profile mode to only
            these field names; None resolves every field the profile defines.
    """

    def __init__(
        self,
        user_input: dict[str, Any],
        selected_profile: str | None = None,
        manual_fields: dict[str, Any] | None = None,
        extraction_mode: str = "profile",
        profile_field_checklist: list[str] | None = None,
    ) -> None:
        self._user_input = user_input
        self._selected_profile = selected_profile
        self._manual_fields = manual_fields or {}
        self._extraction_mode = extraction_mode
        self._profile_field_checklist = profile_field_checklist  # None means "all fields"

    # =========================================================
    # PUBLIC ENTRY POINT
    # =========================================================

    def translate(self) -> dict[str, Any]:
        """Produce and return a valid blueprint dict.

        Runs, in order: required-field validation, extraction-field
        resolution (profile or manual), structure-preserving assembly,
        and a final validation pass over the assembled blueprint.
        """
        self._validate_required_top_level_fields()
        extraction_fields = self._resolve_extraction_fields()
        blueprint = self._assemble_blueprint(extraction_fields)
        self._final_validation(blueprint)
        return blueprint

    # =========================================================
    # STEP 1: REQUIRED-FIELD VALIDATION
    # =========================================================

    def _validate_required_top_level_fields(self) -> None:
        required_keys = [
            "blueprint_id",
            "id",
            "target_topic",
            "seeds",
            "domains",
            "scoring",
            "expansion",
            "stop_conditions",
        ]
        for key in required_keys:
            if key not in self._user_input:
                raise BlueprintValidationError(
                    f"user_input is missing required top-level key {key!r}."
                )

        # Validate scoring strategy.
        scoring = self._user_input["scoring"]
        if "strategy" not in scoring:
            raise BlueprintValidationError("scoring section is missing 'strategy'.")
        validate_strategy(scoring["strategy"])

        # Validate scoring params.
        params = scoring.get("params", {})
        for pk in ("scoring_type", "model_information"):
            if pk not in params:
                raise BlueprintValidationError(f"scoring.params is missing required key {pk!r}.")

        # Validate expansion.
        expansion = self._user_input["expansion"]
        for ek in ("style", "num_descriptions", "llm_type", "llm_model"):
            if ek not in expansion:
                raise BlueprintValidationError(f"expansion section is missing required key {ek!r}.")

        # Validate stop_conditions.
        sc = self._user_input["stop_conditions"]
        for sk in ("max_nodes", "max_depth", "max_duration", "no_progress_timeout", "stop_url"):
            if sk not in sc:
                raise BlueprintValidationError(f"stop_conditions is missing required key {sk!r}.")
        # priority_strategy is optional -- falls back to
        # DEFAULT_PRIORITY_STRATEGY when omitted -- but if the
        # user did supply one, it must be a real src/crawlviz/priority/strategy.py entry.
        if "priority_strategy" in sc:
            validate_priority_strategy(sc["priority_strategy"])

    # =========================================================
    # STEP 2: EXTRACTION FIELD RESOLUTION
    # =========================================================

    def _resolve_extraction_fields(self) -> dict[str, Any]:
        if self._extraction_mode == "profile":
            return self._resolve_profile_fields()
        elif self._extraction_mode == "manual":
            return self._resolve_manual_fields()
        else:
            raise BlueprintValidationError(
                f"Unknown extraction_mode {self._extraction_mode!r}. Must be 'profile' or 'manual'."
            )

    def _resolve_profile_fields(self) -> dict[str, Any]:
        """Load the selected profile and return its resolved field definitions."""
        try:
            return resolve_profile_fields(self._selected_profile, self._profile_field_checklist)
        except ProfileError as exc:
            raise BlueprintValidationError(str(exc)) from exc

    def _resolve_manual_fields(self) -> dict[str, Any]:
        """Validate and build field definitions from manually supplied data."""
        if not self._manual_fields:
            raise BlueprintValidationError(
                "extraction_mode is 'manual' but no manual_fields were provided."
            )
        resolved: dict[str, Any] = {}
        for field_name, field_def in self._manual_fields.items():
            validate_field_dict(field_name, field_def)
            resolved[field_name] = build_field(field_name, field_def)
        return resolved

    # =========================================================
    # STEP 3: STRUCTURE-PRESERVING ASSEMBLY
    # =========================================================

    def _assemble_blueprint(self, extraction_fields: dict[str, Any]) -> dict[str, Any]:
        """Assemble the final blueprint dict.

        Structure is fixed -- only values are substituted; keys and their
        order are preserved.
        """
        ui = self._user_input

        blueprint: dict[str, Any] = {
            "blueprint_id": ui["blueprint_id"],
            "id": ui["id"],
            "target_topic": ui["target_topic"],
            "seeds": copy.deepcopy(ui["seeds"]),
            "domains": copy.deepcopy(ui["domains"]),
            "scoring": {
                "strategy": ui["scoring"]["strategy"],
                "params": {
                    "scoring_type": ui["scoring"]["params"]["scoring_type"],
                    "model_information": ui["scoring"]["params"]["model_information"],
                },
            },
            "expansion": {
                "style": ui["expansion"]["style"],
                "num_descriptions": ui["expansion"]["num_descriptions"],
                "llm_type": ui["expansion"]["llm_type"],
                "llm_model": ui["expansion"]["llm_model"],
            },
            "extraction": {
                "mode": "document",
                "fields": extraction_fields,
            },
            "stop_conditions": {
                "max_nodes": ui["stop_conditions"]["max_nodes"],
                "max_depth": ui["stop_conditions"]["max_depth"],
                "max_duration": ui["stop_conditions"]["max_duration"],
                "no_progress_timeout": ui["stop_conditions"]["no_progress_timeout"],
                "stop_url": ui["stop_conditions"]["stop_url"],
                "priority_strategy": ui["stop_conditions"].get(
                    "priority_strategy", DEFAULT_PRIORITY_STRATEGY
                ),
            },
        }
        return blueprint

    # =========================================================
    # STEP 4: FINAL VALIDATION
    # =========================================================

    def _final_validation(self, blueprint: dict[str, Any]) -> None:
        """Post-assembly validation pass over the complete blueprint.

        Raises:
            BlueprintValidationError: On any constraint violation.
        """
        # Strategies, field types, export types, seeds and domains are checked by the
        # schema pass below (and the strategies also in step 1). Only the transform
        # parameters are not: the schema accepts any extra keys on a step.
        for field_name, field_def in blueprint["extraction"]["fields"].items():
            validate_transform_pipeline(field_def.get("transform", []), field_name)

        # Schema pass: validates the *assembled* blueprint against
        # blueprint_schema.Blueprint, the one place the shape is defined (see its
        # docstring for the "producer/consumer shape drifted apart" bug class).
        try:
            Blueprint.model_validate(blueprint)
        except pydantic.ValidationError as e:
            raise BlueprintValidationError(
                f"Assembled blueprint failed schema validation: {e}"
            ) from e


# =========================================================
# CONVENIENCE FACTORY
# =========================================================


def translate_blueprint(
    user_input: dict[str, Any],
    selected_profile: str | None = None,
    manual_fields: dict[str, Any] | None = None,
    extraction_mode: str = "profile",
    profile_field_checklist: list[str] | None = None,
) -> dict[str, Any]:
    """Convenience wrapper around BlueprintTranslator.translate().

    Returns:
        A valid blueprint ready to be written to disk and consumed by
        BootStrapper / Crawler.
    """
    translator = BlueprintTranslator(
        user_input=user_input,
        selected_profile=selected_profile,
        manual_fields=manual_fields,
        extraction_mode=extraction_mode,
        profile_field_checklist=profile_field_checklist,
    )
    return translator.translate()


# =========================================================
# USAGE EXAMPLES
# =========================================================

if __name__ == "__main__":
    # Example 1: profile mode
    user_input_profile = {
        "blueprint_id": "wikimd_diabetes_v2",
        "id": "beta_4",
        "target_topic": "TYPE 2 DIABETES",
        "seeds": [
            {
                "url": "https://wikimd.org/wiki/Diabetes_mellitus_type_2",
                "domain": "https://www.wikimd.org",
            }
        ],
        "domains": {
            "wikimd": {
                "base_url": "https://www.wikimd.org",
                "link_selector": (
                    ".//a[starts-with(@href, '/wiki/') and not(contains(@href, ':')) "
                    "and not(contains(@href, 'Main_Page'))]"
                ),
            }
        },
        "scoring": {
            "strategy": "TOPICAL",
            "params": {
                "scoring_type": "openrouter",
                "model_information": "openai/gpt-4o:free",
            },
        },
        "expansion": {
            "style": "rich",
            "num_descriptions": 50,
            "llm_type": "openrouter",
            "llm_model": "openai/gpt-4o:free",
        },
        "stop_conditions": {
            "max_nodes": 120000,
            "max_depth": 6000,
            "max_duration": 900000,
            "no_progress_timeout": 1000000,
            "stop_url": "",
        },
    }

    blueprint_profile = translate_blueprint(
        user_input=user_input_profile,
        selected_profile="wikimd_standard",
        extraction_mode="profile",
        profile_field_checklist=["title", "paragraphs", "categories"],
    )
    print("=== PROFILE MODE BLUEPRINT ===")
    print(json.dumps(blueprint_profile, indent=2))

    # Example 2: manual mode
    manual_fields_example = {
        "title": {
            "selector": "//h1[@id='firstHeading']",
            "type": "scalar",
            "transform": [{"type": "strip"}],
            "export_type": "text",
        },
        "summary": {
            "selector": "//div[@id='mw-content-text']//p[1]",
            "type": "scalar",
            "transform": [
                {"type": "strip"},
                {"type": "truncate", "max_len": 500},
            ],
            "export_type": "text",
        },
    }

    blueprint_manual = translate_blueprint(
        user_input=user_input_profile,
        manual_fields=manual_fields_example,
        extraction_mode="manual",
    )
    print("\n=== MANUAL MODE BLUEPRINT ===")
    print(json.dumps(blueprint_manual, indent=2))
