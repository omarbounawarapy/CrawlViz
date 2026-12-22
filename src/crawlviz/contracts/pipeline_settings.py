"""The `pipelines.<key>` settings sections under their one-key names.

Each stage reads its workers and queue bound from ``pipelines.<key>``. Before the one-key names those
keys were the old pipeline names (``requests``, ``processing``, ...); after it they are the
stage keys (``fetch``, ``extract``, ...). ``rename_pipeline_settings`` is the migration
step that moves a settings patch from the old names to the new ones. It is one source for
every format that holds a settings patch: the settings file, each saved preset and the
``runtime_config`` of a run manifest.

The settings file registers it as its step from version 1 to 2; the presets file applies it
to each saved preset, and the run manifest to its ``runtime_config``, in the same step.
"""

from __future__ import annotations

import copy
from typing import Final

from .versioning import Document, StoredFormatError

PIPELINES_SECTION: Final = "pipelines"

# Old section key -> current key. `storage` and `retry` already have their current key.
PIPELINE_SETTING_RENAMES: Final[dict[str, str]] = {
    "processing": "extract",
    "requests": "fetch",
    "scoring": "score",
    "filtering": "filter",
    "priority": "prioritize",
    "transformation": "transform",
    "debugging": "debug_log",
}


def rename_pipeline_settings(patch: Document) -> Document:
    """A copy of ``patch`` whose ``pipelines`` sections use the current keys.

    A patch already on the new keys, or without a ``pipelines`` object, comes back equal.
    Raises ``StoredFormatError`` when one section appears under both its old and new key,
    because either value could be the one the user meant."""
    migrated = copy.deepcopy(patch)
    sections = migrated.get(PIPELINES_SECTION)
    if not isinstance(sections, dict):
        # Missing, or malformed: the settings model reports a malformed section with its path.
        return migrated
    for old_key, new_key in PIPELINE_SETTING_RENAMES.items():
        if old_key in sections and new_key in sections:
            raise StoredFormatError(
                f"{PIPELINES_SECTION}.{old_key} and {PIPELINES_SECTION}.{new_key} are the "
                f"same setting under its old and new name. Keep only "
                f"{PIPELINES_SECTION}.{new_key}."
            )
    migrated[PIPELINES_SECTION] = {
        PIPELINE_SETTING_RENAMES.get(key, key): value for key, value in sections.items()
    }
    return migrated
