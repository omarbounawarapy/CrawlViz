"""`file_lock` gives every caller the same lock for one file."""

from pathlib import Path

import pytest

from crawlviz.shared import file_lock


def test_two_spellings_of_one_path_share_a_lock(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.chdir(tmp_path)
    assert file_lock("store.json") is file_lock(tmp_path / "sub" / ".." / "store.json")


def test_two_files_have_their_own_locks(tmp_path: Path) -> None:
    assert file_lock(tmp_path / "a.json") is not file_lock(tmp_path / "b.json")


def test_the_holder_may_take_the_lock_again(tmp_path: Path) -> None:
    with file_lock(tmp_path / "a.json"), file_lock(tmp_path / "a.json"):
        pass
