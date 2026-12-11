"""Settings models: the base every section extends and the field helper with UI hints.

Each domain defines its settings section with these (ADR 7); `crawlviz.config` composes
the sections into `RuntimeConfig`.
"""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


# Every hint is keyword-only and optional; they mirror the ui_* keys the settings page reads.
def settings_field(  # noqa: PLR0913
    default: Any,
    description: str,
    section: str,
    widget: str = "number",
    *,
    unit: str | None = None,
    apply: str = "next_run",
    advanced: bool = False,
    options: list[Any] | None = None,
    step: float | None = None,
    pair: str | None = None,
    active_when: tuple[str, Any] | None = None,
    effect: str | None = None,
    **constraints: Any,
) -> Any:  # Any: a pydantic FieldInfo, typed as the field's value
    """Field with the ui hints the settings page renders from.

    ``apply`` is ``next_run`` (read at Crawler construction) or ``live``
    (read per loop iteration through the run's LiveSettings). ``step`` is the
    increment a number control moves by (seconds default to 0.1); ``pair``
    names the sibling field drawn on the same two-thumb range, the earlier
    field being the lower bound; ``active_when`` is ``(sibling, value)`` and
    dims the control while that sibling holds another value; ``effect`` is
    one plain sentence on what changes when the value is raised or changed."""
    extra: dict[str, Any] = {
        "ui_section": section,
        "ui_widget": widget,
        "ui_apply": apply,
        "ui_advanced": advanced,
    }
    if unit is not None:
        # "" marks a number that is deliberately unitless (a count or a multiplier).
        extra["ui_unit"] = unit
    if effect:
        extra["ui_effect"] = effect
    if step is None and unit == "s":
        step = 0.1
    if step is not None:
        extra["ui_step"] = step
    if pair:
        extra["ui_pair"] = pair
    if active_when:
        extra["ui_active_when"] = {"field": active_when[0], "value": active_when[1]}
    if options:
        extra["ui_options"] = options
    if isinstance(default, (dict, list)):
        return Field(
            default_factory=lambda: type(default)(default),
            description=description,
            json_schema_extra=extra,
            **constraints,
        )
    return Field(default=default, description=description, json_schema_extra=extra, **constraints)


class ConfigSection(BaseModel):
    """Base of every settings model: a key the model does not have is an error, not a
    silent drop, so a misspelt or unmigrated stored key is reported with its path."""

    model_config = ConfigDict(extra="forbid")
