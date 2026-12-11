"""A stage failure reaches traces, the debug log and the UI, so its message is masked and capped."""

import ast
from pathlib import Path

from crawlviz.shared import REDACTED, describe_error

SRC = Path(__file__).resolve().parent.parent / "src" / "crawlviz"
LONG_MESSAGE_CHARS = 10_000


def test_a_credential_in_an_exception_message_is_masked() -> None:
    message = describe_error(ValueError("failed with Authorization: Bearer sk-live-123"))
    assert "sk-live-123" not in message and REDACTED in message


def test_a_long_exception_message_is_cut() -> None:
    assert len(describe_error(ValueError("x" * LONG_MESSAGE_CHARS))) < LONG_MESSAGE_CHARS


def test_an_exception_without_a_message_is_named_by_its_class() -> None:
    assert describe_error(TimeoutError()) == "TimeoutError"


def _raw_error_messages(tree: ast.AST) -> list[int]:
    """Lines where an ``error_message=`` keyword is given ``str(<name>)`` directly."""
    return [
        keyword.value.lineno
        for node in ast.walk(tree)
        if isinstance(node, ast.Call)
        for keyword in node.keywords
        if keyword.arg == "error_message"
        and isinstance(keyword.value, ast.Call)
        and isinstance(keyword.value.func, ast.Name)
        and keyword.value.func.id == "str"
    ]


def test_no_failure_event_carries_a_raw_exception_message() -> None:
    found = {
        str(path.relative_to(SRC)): lines
        for path in SRC.rglob("*.py")
        if (lines := _raw_error_messages(ast.parse(path.read_text(encoding="utf-8"))))
    }
    assert not found, f"use describe_error(exc) for error_message: {found}"
