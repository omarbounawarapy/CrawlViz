"""One lock per file, for code that reads a file, changes it and writes it back."""

import os
import threading
from pathlib import Path

_FILE_LOCKS: dict[Path, threading.RLock] = {}
_FILE_LOCKS_GUARD = threading.Lock()


def file_lock(path: str | os.PathLike[str]) -> threading.RLock:
    """The lock every thread of this process shares for the file at ``path``.

    Hold it from the read to the write, or two changes at the same time lose one of them.
    The same thread may take it again. It does not guard against other processes.
    """
    with _FILE_LOCKS_GUARD:
        return _FILE_LOCKS.setdefault(Path(path).resolve(), threading.RLock())
