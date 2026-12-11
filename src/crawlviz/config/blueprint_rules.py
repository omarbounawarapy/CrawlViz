"""Checks on the values a blueprint may hold, and the builder for one extraction field.

`BlueprintTranslator` calls these on user input; each raises `BlueprintValidationError`
with a message that names the bad value and the allowed ones.
"""

from typing import Any

from crawlviz.config.blueprint_schema import (
    _PARAMETERISED_TRANSFORMS,
    ALLOWED_EXPORT_TYPES,
    ALLOWED_FIELD_TYPES,
    ALLOWED_PRIORITY_STRATEGIES,
    ALLOWED_STRATEGIES,
    ALLOWED_TRANSFORMS,
)


class BlueprintValidationError(ValueError):
    """Raised when user-supplied data would violate blueprint constraints."""


def validate_strategy(strategy: str) -> None:
    if strategy not in ALLOWED_STRATEGIES:
        raise BlueprintValidationError(
            f"Unknown strategy {strategy!r}. Allowed: {sorted(ALLOWED_STRATEGIES)}"
        )


def validate_priority_strategy(priority_strategy: str) -> None:
    if priority_strategy not in ALLOWED_PRIORITY_STRATEGIES:
        raise BlueprintValidationError(
            f"Unknown priority_strategy {priority_strategy!r}. "
            f"Allowed: {sorted(ALLOWED_PRIORITY_STRATEGIES)}"
        )


def validate_export_type(export_type: str, field_name: str) -> None:
    if export_type not in ALLOWED_EXPORT_TYPES:
        raise BlueprintValidationError(
            f"Invalid export_type {export_type!r} on field {field_name!r}. "
            f"Allowed: {sorted(ALLOWED_EXPORT_TYPES)}"
        )


def validate_field_type(field_type: str, field_name: str) -> None:
    if field_type not in ALLOWED_FIELD_TYPES:
        raise BlueprintValidationError(
            f"Invalid type {field_type!r} on field {field_name!r}. "
            f"Allowed: {sorted(ALLOWED_FIELD_TYPES)}"
        )


def validate_transform_step(step: dict[str, Any], field_name: str) -> None:
    """Validate a single transform step dict."""
    if "type" not in step:
        raise BlueprintValidationError(
            f"Transform step on field {field_name!r} is missing 'type' key."
        )
    t_type = step["type"]
    if t_type not in ALLOWED_TRANSFORMS:
        raise BlueprintValidationError(
            f"Unknown transform {t_type!r} on field {field_name!r}. "
            f"Allowed: {sorted(ALLOWED_TRANSFORMS)}"
        )
    # Validate required params for parameterised transforms.
    if t_type in _PARAMETERISED_TRANSFORMS:
        for required_key in _PARAMETERISED_TRANSFORMS[t_type]:
            # Provide a default for 'max_len' if missing.
            if t_type == "truncate" and required_key == "max_len":
                step.setdefault("max_len", 300)
            elif required_key not in step:
                raise BlueprintValidationError(
                    f"Transform {t_type!r} on field {field_name!r} "
                    f"requires parameter {required_key!r}."
                )
    # No-config transforms carrying extra params are accepted without warning.


def validate_transform_pipeline(pipeline: list[dict[str, Any]], field_name: str) -> None:
    for step in pipeline:
        validate_transform_step(step, field_name)


def validate_field_dict(field_name: str, field_def: dict[str, Any]) -> None:
    """Full validation of a manually supplied field definition."""
    for required in ("selector", "type", "export_type"):
        if required not in field_def:
            raise BlueprintValidationError(
                f"Field {field_name!r} is missing required key {required!r}."
            )
    validate_field_type(field_def["type"], field_name)
    validate_export_type(field_def["export_type"], field_name)
    pipeline = field_def.get("transform", [])
    validate_transform_pipeline(pipeline, field_name)


# =========================================================
# FIELD BUILDER
# =========================================================


def build_field(field_name: str, field_def: dict[str, Any]) -> dict[str, Any]:
    """Return a fully-specified field dict ready for injection into the blueprint.

    Expected keys in `field_def` (manual mode):
        selector: str
        type: "scalar" | "list"
        transform: list of transform-step dicts (may be empty)
        export_type: "text" | "real" | "int" | "json"
    """
    return {
        "selector": field_def["selector"],
        "type": field_def["type"],
        "transform": list(field_def.get("transform", [])),
        "export_type": field_def["export_type"],
    }


# =========================================================
# MAIN CLASS
# =========================================================
