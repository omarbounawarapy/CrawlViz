"""Two settings changes at the same time are both kept."""

from pathlib import Path

import pytest

from crawlviz.config import settings_store
from tests.shared.overlapping_writers import run_overlapping


def test_two_saves_at_once_keep_both_changes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings_file = tmp_path / "settings.json"
    run_overlapping(
        monkeypatch,
        settings_store,
        "read_stored",
        [
            lambda: settings_store.save_settings(settings_file, {"fetch": {"min_delay": 4.0}}),
            lambda: settings_store.save_settings(settings_file, {"fetch": {"jitter_max": 0.7}}),
        ],
    )
    monkeypatch.undo()
    stored = settings_store.read_stored(settings_file)
    assert stored == {"fetch": {"min_delay": 4.0, "jitter_max": 0.7}}


def test_a_section_reset_during_a_save_keeps_the_saved_change(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings_file = tmp_path / "settings.json"
    settings_store.save_settings(
        settings_file, {"scoring_cascade": {"high_score_llm_fraction": 0.2}}
    )
    run_overlapping(
        monkeypatch,
        settings_store,
        "read_stored",
        [
            lambda: settings_store.save_settings(settings_file, {"fetch": {"min_delay": 4.0}}),
            lambda: settings_store.reset_settings(settings_file, "scoring_cascade"),
        ],
    )
    monkeypatch.undo()
    assert settings_store.read_stored(settings_file) == {"fetch": {"min_delay": 4.0}}
