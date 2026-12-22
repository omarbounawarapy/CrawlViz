"""Runs two writers of one stored file so that both would read it before either writes."""

import contextlib
import threading
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest

# How long a reader waits for the other one. A correct writer holds the file's lock while it
# waits, so the other cannot read yet and the wait runs out.
OVERLAP_WAIT_SECONDS = 0.3


def run_overlapping(
    monkeypatch: pytest.MonkeyPatch,
    owner: Any,  # Any: the module that holds the read function.
    read_name: str,
    writers: Sequence[Callable[[], object]],
) -> None:
    """Run ``writers`` at once, holding each ``owner.<read_name>`` until all of them have read."""
    all_have_read = threading.Barrier(len(writers))
    read = getattr(owner, read_name)

    def read_and_wait(*args: Any, **kwargs: Any) -> Any:  # Any: passes the call through.
        result = read(*args, **kwargs)
        # A broken barrier means the others are waiting for the lock, which is the point.
        with contextlib.suppress(threading.BrokenBarrierError):
            all_have_read.wait(timeout=OVERLAP_WAIT_SECONDS)
        return result

    monkeypatch.setattr(owner, read_name, read_and_wait)
    with ThreadPoolExecutor(max_workers=len(writers)) as pool:
        for done in [pool.submit(writer) for writer in writers]:
            done.result()
