import asyncio
import logging
import re
from collections.abc import Callable
from typing import Any

from crawlviz.events import (
    BasePipeline,
    ContentFilteredEvent,
    TransformationCompletedEvent,
    TransformationFailedEvent,
    TransformationStartedEvent,
)
from crawlviz.shared import EventEmitter, describe_error

logger = logging.getLogger(__name__)

# A blueprint pattern runs against page text we do not control. Beyond this many
# characters the transform is skipped, so a backtracking pattern cannot stall a worker.
MAX_REGEX_INPUT_CHARS = 100_000

# An extracted item, and the hash that tells it from the items seen before.
ItemWithHash = tuple[dict[str, Any], str]


class TransformStage(BasePipeline):
    """Applies each field's configured transform chain to extracted items.

    Transform steps are declared per field in the blueprint's extraction
    config, e.g. ``{"type": "regex", "pattern": "..."}``, and dispatched
    through the `transforms` registry below.
    """

    def __init__(
        self,
        event_broker: EventEmitter,
        extraction_blueprint: dict[str, Any],
        *,
        max_concurrency: int,
        max_queue_size: int = 0,
    ):
        super().__init__(max_concurrency=max_concurrency)
        self.event_broker = event_broker
        self.extraction_blueprint = extraction_blueprint
        self.queue = asyncio.Queue(maxsize=max_queue_size)

        # Transform registry
        self.transforms: dict[str, Callable[[Any, dict[str, Any]], Any]] = {
            "regex": self._regex,
            "regex_extract": self._regex_extract,
            "lowercase": self._lowercase,
            "strip": self._strip,
            "join": self._join,
            "truncate": self._truncate,
            "deduplicate": self._deduplicate,
        }

    @property
    def event_types(self) -> tuple[type, ...]:
        return (ContentFilteredEvent,)

    # =========================================================
    # PROCESS ONE QUEUED EVENT
    # =========================================================
    async def _process(self, event: ContentFilteredEvent, worker_id: int) -> None:
        node = event.node

        try:
            await self.event_broker.emit(
                TransformationStartedEvent(
                    correlation_id=str(node.get_id()),
                    worker_id=worker_id,
                    node_id=str(node.get_id()),
                    items_count=len(event.items),
                )
            )

            transformed_items = self._transform_items(event.items)

            await self.event_broker.emit(
                TransformationCompletedEvent(
                    correlation_id=str(node.get_id()),
                    node=node,
                    links=event.links,
                    transformed_items=transformed_items,
                    output_count=len(transformed_items),
                )
            )

        except Exception as e:
            node.fail()
            await self.event_broker.emit(
                TransformationFailedEvent(
                    correlation_id=str(node.get_id()),
                    node=node,
                    error_type=type(e).__name__,
                    error_message=describe_error(e),
                )
            )

    # =========================================================
    # CORE TRANSFORM ENGINE
    # =========================================================
    def _transform_items(self, items: list[ItemWithHash]) -> list[ItemWithHash]:
        field_specs = (self.extraction_blueprint or {}).get("fields", {})

        transformed = []

        for item, item_hash in items:
            new_item = {}

            for field, value in item.items():
                spec = field_specs.get(field, {})
                transforms = spec.get("transform", [])

                new_value = value

                for t in transforms:
                    t_type = t.get("type")
                    handler = self.transforms.get(t_type)

                    if handler:
                        new_value = handler(new_value, t)

                new_item[field] = new_value

            transformed.append((new_item, item_hash))

        return transformed

    # =========================================================
    # TRANSFORM OPERATIONS
    # =========================================================

    @staticmethod
    def _fits_regex_limit(text: str, transform_type: str, pattern: str) -> bool:
        """True if `text` is short enough for a regex; otherwise log and let the caller skip."""
        if len(text) <= MAX_REGEX_INPUT_CHARS:
            return True
        logger.warning(
            "Skipping %s transform: input is %d characters, limit is %d (pattern %.60r)",
            transform_type,
            len(text),
            MAX_REGEX_INPUT_CHARS,
            pattern,
        )
        return False

    def _regex(self, value: Any, config: dict[str, Any]) -> Any:
        """``{"type": "regex", "pattern": ...}``: first match (or its first
        capture group, if the pattern has one), else None.
        """
        if value is None:
            return None

        pattern = config.get("pattern")
        if not pattern:
            return value

        text = str(value)
        if not self._fits_regex_limit(text, "regex", pattern):
            return value

        match = re.search(pattern, text)

        if not match:
            return None

        return match.group(1) if match.groups() else match.group(0)

    def _lowercase(self, value: Any, config: dict[str, Any]) -> Any:
        """``{"type": "lowercase"}``: lowercase a string value; other types pass through."""
        if isinstance(value, str):
            return value.lower()
        return value

    def _strip(self, value: Any, config: dict[str, Any]) -> Any:
        """``{"type": "strip"}``: strip whitespace from a string value; other types pass through."""
        if isinstance(value, str):
            return value.strip()
        return value

    def _regex_extract(self, value: Any, config: dict[str, Any]) -> Any:
        """``{"type": "regex_extract", "pattern": ...}``: every match of `pattern`."""
        pattern = config.get("pattern")

        if not pattern:
            return value

        text = value if isinstance(value, str) else " ".join(map(str, value))
        if not self._fits_regex_limit(text, "regex_extract", pattern):
            return value

        return re.findall(pattern, text)

    def _deduplicate(self, value: Any, config: dict[str, Any]) -> Any:
        """``{"type": "deduplicate"}``: drop case/whitespace-insensitive duplicates from a list."""
        if not isinstance(value, list):
            return value

        seen = set()
        result = []

        for v in value:
            v_str = str(v).strip().lower()
            if v_str not in seen:
                seen.add(v_str)
                result.append(v)

        return result

    def _truncate(self, value: Any, config: dict[str, Any]) -> Any:
        """``{"type": "truncate", "max_len": ...}``: cap the stringified
        value's length (default 300).
        """
        max_len = config.get("max_len", 300)

        if isinstance(value, list):
            value = " ".join([str(v) for v in value])

        return str(value)[:max_len]

    def _join(self, value: Any, config: dict[str, Any]) -> Any:
        """``{"type": "join", "sep": ...}``: join a list into one string
        (default separator: space).
        """
        if isinstance(value, list):
            sep = config.get("sep", " ")
            return sep.join([str(v) for v in value])
        return str(value)
