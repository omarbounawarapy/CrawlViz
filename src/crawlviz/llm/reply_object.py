"""The JSON object in a provider's answer, as every translator reads it."""

import json
import logging
import re
from collections.abc import Callable
from typing import Any

logger = logging.getLogger(__name__)

_FENCE_START = re.compile(r"^```(?:json)?\s*")
_FENCE_END = re.compile(r"\s*```$")


def read_reply_object(
    response: Any, find_text: Callable[[Any], Any], provider: str
) -> dict[str, Any]:  # Any: provider JSON
    """The object the model wrote, from the text (or object) ``find_text`` takes out of
    ``response``. A markdown fence around it is dropped.

    Never raises: an answer of another shape is logged and gives an empty dict, so one bad
    reply does not end the stage that asked.
    """
    try:
        written = find_text(response)
        if isinstance(written, dict):
            return written
        data = json.loads(_FENCE_END.sub("", _FENCE_START.sub("", written.strip())))
        if not isinstance(data, dict):
            raise ValueError(f"Expected dict, got {type(data).__name__}")
        return data
    except Exception as error:
        logger.warning(
            "Failed to parse %s response: %s. Raw response: %.300s", provider, error, response
        )
        return {}
