"""Reading a run's event log, which can hold a hundred thousand messages."""

import json
from collections.abc import Collection, Iterator
from pathlib import Path
from typing import Any


# Any: a recorded message is JSON as it was sent to the UI.
def read_messages(path: Path, types: Collection[str]) -> Iterator[dict[str, Any]]:
    """The messages of these types, oldest first. Most lines are stage ticks, so a line is only
    parsed when the name of a type appears in it."""
    marks = [f'"type": "{message_type}"'.encode() for message_type in types]
    with path.open("rb") as log:
        for line in log:
            if not any(mark in line for mark in marks):
                continue
            try:
                message = json.loads(line)
            except ValueError:
                continue  # the last line of a crawl that was killed, or is still written
            if message.get("type") in types:
                yield message
