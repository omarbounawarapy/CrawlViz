"""The ``SETTINGS_CHANGED`` wire message: settings changed on the running crawl.

It is recorded with the run, so a replay shows when a value changed. ``docs/crawl_messages.ts``
documents it; ``tests/contracts/test_wire_protocol.py`` checks the two agree.
"""

from __future__ import annotations

from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, Field

SETTINGS_CHANGED: Final = "SETTINGS_CHANGED"


class SettingChange(BaseModel):
    """One setting and its value before and after. Every setting a crawl takes while it
    runs is a number."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    # Dotted, such as ``fetch.min_delay``.
    path: str
    old: float
    new: float
    # As the settings form shows it, such as ``s``; empty for a count.
    unit: str = ""


class SettingsChangedMessage(BaseModel):
    """Settings of the running crawl changed. ``ts`` is when it was sent (unix seconds)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    type: Literal["SETTINGS_CHANGED"] = SETTINGS_CHANGED
    ts: float = Field(ge=0)
    changes: list[SettingChange]
