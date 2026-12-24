"""Replies of the configuration, API key and template routes.

Routes that answer with whole settings declare ``RuntimeConfig`` itself. Stored settings
hold only what differs from the defaults, so they stay plain JSON."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, NonNegativeInt

from crawlviz.config.runtime_config import RuntimeConfig

JsonObject = dict[str, Any]  # Any: settings and blueprints are JSON with schemas of their own


class _Reply(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SettingProblem(_Reply):
    """A setting that cannot be used; ``path`` is dotted, as in ``fetch.min_delay``."""

    path: str
    message: str


class SettingsCheckReply(_Reply):
    """``values`` are the checked settings under their current names, only when valid."""

    valid: bool
    errors: list[SettingProblem]
    values: JsonObject | None = None


class PromptBlock(_Reply):
    """One part of the scoring prompt, and whether a person may change it."""

    id: str
    title: str
    kind: Literal["editable", "generated", "locked"]
    note: str
    text: str


class PromptPreviewReply(_Reply):
    blocks: list[PromptBlock]
    prompt: str


class ProviderSummary(_Reply):
    """A provider, the models blueprints use from it and how many keys are saved."""

    models: list[str]
    keys: NonNegativeInt
    needs_key: bool


class MaskedKey(_Reply):
    """A saved API key, never shown whole. ``last_used`` is null until a crawl uses it."""

    id: str
    last4: str
    last_used: float | None


class AddKeyReply(_Reply):
    id: str


class RemoveKeyReply(_Reply):
    removed: str


class TemplateListReply(_Reply):
    templates: list[str]


class SaveTemplateReply(_Reply):
    name: str


class DeleteTemplateReply(_Reply):
    deleted: str


class SettingChange(_Reply):
    """A setting whose value differs; a side without the setting is null."""

    path: str
    old: Any  # Any: a setting's value has the type its own field declares
    new: Any  # Any: as above


class PresetGoal(_Reply):
    """A starting point of the goal guide, with the settings it stands for."""

    label: str
    values: JsonObject
    description: str


class PresetListReply(_Reply):
    """The presets by name. ``labels`` and ``descriptions`` cover the built-in ones."""

    builtin: dict[str, JsonObject]
    labels: dict[str, str]
    descriptions: dict[str, str]
    user: dict[str, JsonObject]
    goals: dict[str, PresetGoal]


class ImportPresetsReply(_Reply):
    """The names the presets were saved under."""

    imported: list[str]


class SavePresetReply(_Reply):
    saved: str


class RemovePresetReply(_Reply):
    removed: str


class PresetPreviewReply(_Reply):
    changes: list[SettingChange]


class ApplyPresetReply(RuntimeConfig):
    """The settings after the preset, and what it changed."""

    changes: list[SettingChange]
