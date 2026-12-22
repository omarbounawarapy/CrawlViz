"""Write a file so a crash or a full disk never leaves half of it behind.

Every write goes to its own uniquely named temp file beside the target, so writers in
other threads or processes never share one. On Windows ``file_mode`` sets no ACL: only the
read-only bit of the mode is honoured, so a secrets file there is as private as its folder.
"""

import contextlib
import os
import secrets
from collections.abc import Iterator
from pathlib import Path
from typing import IO, Any

TEMP_SUFFIX = ".tmp"
# Create the temp file or fail: never open one that exists, never follow a symlink, and
# never translate newlines (Windows).
NEW_FILE_FLAGS = (
    os.O_WRONLY
    | os.O_CREAT
    | os.O_EXCL
    | getattr(os, "O_NOFOLLOW", 0)
    | getattr(os, "O_BINARY", 0)
)
# What ``open(path, "w")`` uses, so the process umask still decides the mode by default.
DEFAULT_FILE_MODE = 0o666
# Random part of a temp name, in bytes; a name taken by someone else is retried.
TEMP_NAME_RANDOM_BYTES = 8
MAX_TEMP_NAME_ATTEMPTS = 100


def _create_temp_file(target: Path, create_mode: int) -> tuple[int, Path]:
    """Create a new, empty temp file beside ``target``; return its descriptor and path."""
    for _ in range(MAX_TEMP_NAME_ATTEMPTS):
        temp = target.with_name(
            f"{target.name}.{secrets.token_hex(TEMP_NAME_RANDOM_BYTES)}{TEMP_SUFFIX}"
        )
        try:
            return os.open(temp, NEW_FILE_FLAGS, create_mode), temp
        except FileExistsError:
            continue
    raise FileExistsError(f"no free temp file name beside {target}")


@contextlib.contextmanager
def atomic_open(
    path: str | os.PathLike[str],
    mode: str = "w",
    encoding: str | None = "utf-8",
    *,
    file_mode: int | None = None,
) -> Iterator[IO[Any]]:  # str or bytes handle, chosen by ``mode``
    """Open a temp file beside ``path`` and move it over ``path`` when the block ends.

    The file at ``path`` is replaced only after the new content is flushed to disk;
    if the block raises, the temp file is deleted and ``path`` is left as it was.
    ``mode`` is ``"w"`` for text or ``"wb"`` for bytes.

    The temp file has a name of its own for each write (``<name>.<random>.tmp``), so
    concurrent writers never touch each other's temp file and the last ``os.replace``
    wins whole. It is created in one step and fails if anything is already at that
    path, so it is never written through a symlink. ``file_mode`` sets its permissions at
    creation (for example ``0o600`` for a secrets file), so it is never readable more
    widely, not even for a moment, and is applied again after creation so the umask
    cannot narrow it; the default is the process umask applied to ``0o666``, like
    ``open``. A temp file left by a crash is not reused or deleted: it is not ours to
    know whether another writer still holds it.
    """
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    text_mode = "b" not in mode
    create_mode = DEFAULT_FILE_MODE if file_mode is None else file_mode
    fd, temp = _create_temp_file(target, create_mode)
    try:
        try:
            handle = os.fdopen(fd, mode, encoding=encoding if text_mode else None)
        except BaseException:
            os.close(fd)  # fdopen did not take ownership of the descriptor
            raise
        with handle:
            if file_mode is not None and hasattr(os, "fchmod"):
                os.fchmod(handle.fileno(), file_mode)
            yield handle
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, target)
    except BaseException:
        temp.unlink(missing_ok=True)
        raise


def write_text_atomic(path: str | os.PathLike[str], text: str) -> None:
    """Replace the file at ``path`` with ``text``."""
    with atomic_open(path) as handle:
        handle.write(text)
