"""The one error reply of the API: ``{"error": {"code", "message", "params", "field"}}``.

``code`` comes from `crawlviz.shared.ErrorCode` and the UI turns it into words. ``message``
is plain English for the CLI and the logs. ``params`` are the values the UI's sentence
needs, and ``field`` the settings path a validation error is about (ADR 12).
"""

from pydantic import BaseModel, Field

from crawlviz.shared import ErrorCode, ErrorParam


class ErrorBody(BaseModel):
    """What went wrong, as a code for the UI and a sentence for people."""

    code: ErrorCode
    message: str
    params: dict[str, ErrorParam] = Field(default_factory=dict)
    field: str | None = None


class ErrorReply(BaseModel):
    """The body of every error reply the error handler builds."""

    error: ErrorBody
