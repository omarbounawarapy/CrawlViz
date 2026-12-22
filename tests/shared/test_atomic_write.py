"""Files the app rewrites are replaced whole or not at all."""

import json
import os
import stat
import threading
from pathlib import Path

import pytest

from crawlviz.nlp import SpaceStore
from crawlviz.runs import EventRecorder
from crawlviz.shared import atomic_open, write_text_atomic


def test_write_text_atomic_replaces_the_file_and_leaves_no_temp(tmp_path: Path) -> None:
    target = tmp_path / "out" / "file.json"
    write_text_atomic(target, "first")
    write_text_atomic(target, "second")
    assert target.read_text() == "second"
    assert [p.name for p in target.parent.iterdir()] == ["file.json"]


def test_failed_write_keeps_the_old_file_and_removes_the_temp(tmp_path: Path) -> None:
    target = tmp_path / "file.json"
    target.write_text("old")
    with pytest.raises(RuntimeError), atomic_open(target) as handle:
        handle.write("half of the new con")
        raise RuntimeError("disk full")
    assert target.read_text() == "old"
    assert [p.name for p in tmp_path.iterdir()] == ["file.json"]


def test_binary_mode_writes_bytes(tmp_path: Path) -> None:
    target = tmp_path / "file.bin"
    with atomic_open(target, "wb") as handle:
        handle.write(b"\x00\x01")
    assert target.read_bytes() == b"\x00\x01"


def test_space_index_write_failure_keeps_the_previous_index(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = SpaceStore(str(tmp_path), model_name="m")
    store.record_save("bp", 2, 1)
    before = (tmp_path / "index.json").read_text()

    def explode(*args: object, **kwargs: object) -> str:
        raise OSError("disk full")

    monkeypatch.setattr("crawlviz.shared.jsonio.json.dumps", explode)
    with pytest.raises(OSError):
        store.record_save("bp", 5, 2)
    assert (tmp_path / "index.json").read_text() == before


def test_manifest_is_written_whole(tmp_path: Path) -> None:
    recorder = EventRecorder(tmp_path / "run")
    recorder.write_manifest({"seed": 7})
    recorder.close()
    assert json.loads((tmp_path / "run" / "manifest.json").read_text()) == {"seed": 7}
    assert not list((tmp_path / "run").glob("*.tmp"))


def test_a_symlink_left_at_a_temp_path_is_not_written_through(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    target = tmp_path / "file.json"
    elsewhere = tmp_path / "elsewhere.txt"
    elsewhere.write_text("untouched")
    names = iter(["planted", "fresh"])
    monkeypatch.setattr("crawlviz.shared.atomic_write.secrets.token_hex", lambda _n: next(names))
    (tmp_path / "file.json.planted.tmp").symlink_to(elsewhere)
    write_text_atomic(target, "new content")
    assert elsewhere.read_text() == "untouched"
    assert target.read_text() == "new content"


def test_a_leftover_temp_file_from_a_crash_is_never_reused_or_written_to(tmp_path: Path) -> None:
    target = tmp_path / "file.json"
    leftover = tmp_path / "file.json.crashed.tmp"
    leftover.write_text("old")
    with open(leftover, encoding="utf-8") as reader:
        write_text_atomic(target, "new secret")
        assert reader.read() == "old"
    assert leftover.read_text() == "old"
    assert target.read_text() == "new secret"


@pytest.mark.skipif(os.name == "nt", reason="POSIX file modes")
def test_file_mode_sets_the_permissions_whatever_the_umask(tmp_path: Path) -> None:
    target = tmp_path / "file.json"
    old_umask = os.umask(0o077)
    try:
        with atomic_open(target, file_mode=0o644) as handle:
            handle.write("{}")
    finally:
        os.umask(old_umask)
    assert stat.S_IMODE(target.stat().st_mode) == 0o644


@pytest.mark.skipif(os.name == "nt", reason="POSIX file modes")
def test_a_secrets_file_is_never_group_or_world_readable(tmp_path: Path) -> None:
    target = tmp_path / "secrets.json"
    old_umask = os.umask(0)
    try:
        with atomic_open(target, file_mode=0o600) as handle:
            handle.write("{}")
    finally:
        os.umask(old_umask)
    assert stat.S_IMODE(target.stat().st_mode) == 0o600


@pytest.mark.skipif(os.name == "nt", reason="POSIX file modes")
def test_without_file_mode_the_process_umask_decides(tmp_path: Path) -> None:
    target = tmp_path / "file.json"
    old_umask = os.umask(0o027)
    try:
        write_text_atomic(target, "{}")
    finally:
        os.umask(old_umask)
    assert stat.S_IMODE(target.stat().st_mode) == 0o640


def test_two_writers_to_one_path_never_tear_the_file_or_fail(tmp_path: Path) -> None:
    target = tmp_path / "shared.txt"
    writes_per_thread = 200
    payloads = {"a": "a" * 4096, "b": "b" * 4096}
    errors: list[BaseException] = []
    start = threading.Barrier(len(payloads))

    def write_repeatedly(payload: str) -> None:
        start.wait()
        try:
            for _ in range(writes_per_thread):
                write_text_atomic(target, payload)
                assert target.read_text() in payloads.values()
        except BaseException as error:  # collected and asserted below
            errors.append(error)

    threads = [threading.Thread(target=write_repeatedly, args=(p,)) for p in payloads.values()]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == []
    assert target.read_text() in payloads.values()
    assert [p.name for p in tmp_path.iterdir()] == ["shared.txt"]
