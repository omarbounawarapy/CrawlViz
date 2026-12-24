"""Errors the API turns into one reply shape.

A domain raises a subclass of `CrawlvizError`. The subclass names its `code`, a value of
`ErrorCode` that the UI turns into words, and the HTTP status the API answers with. The
message is plain English for the CLI and the logs; it never holds exception text from a
library, which can carry URLs, keys or page content. `params` holds the values the UI puts
into its sentence, and `field` the settings path a validation error is about.

`ErrorCode` is the one list of codes; the UI's code list is generated from it.
"""

from enum import StrEnum
from http import HTTPStatus
from typing import ClassVar

# What a param may hold: the UI puts it into a sentence, so only scalars.
ErrorParam = str | int | float | bool | None


class ErrorCode(StrEnum):
    """Every code an API error reply can carry."""

    INTERNAL_ERROR = "internal_error"
    REQUEST_INVALID = "request_invalid"
    CRAWL_ALREADY_RUNNING = "crawl_already_running"
    CRAWL_NOT_RUNNING = "crawl_not_running"
    ENDPOINT_OVERRIDE_REFUSED = "endpoint_override_refused"
    INVALID_BLUEPRINT_NAME = "invalid_blueprint_name"
    BLUEPRINT_NOT_FOUND = "blueprint_not_found"
    BLUEPRINT_UNUSABLE = "blueprint_unusable"
    SETTINGS_INVALID = "settings_invalid"
    SETTING_NOT_LIVE = "setting_not_live"
    SETTINGS_FILE_UNREADABLE = "settings_file_unreadable"
    PREFLIGHT_FAILED = "preflight_failed"
    MODEL_LIST_NEEDS_KEY = "model_list_needs_key"
    MODEL_LIST_UNAVAILABLE = "model_list_unavailable"
    PROVIDER_NOT_FOUND = "provider_not_found"
    OFFLINE = "offline"
    SAMPLE_PAGE_UNAVAILABLE = "sample_page_unavailable"
    PROPOSAL_FAILED = "proposal_failed"
    RUN_NOT_FOUND = "run_not_found"
    RUN_IN_PROGRESS = "run_in_progress"
    RUN_UNREADABLE = "run_unreadable"
    RUN_NOT_REPEATABLE = "run_not_repeatable"
    PAGE_NOT_FOUND = "page_not_found"
    DATASET_NOT_FOUND = "dataset_not_found"


class CrawlvizError(Exception):
    """Base of the errors a domain raises for the API to report.

    Subclasses set `code` and `http_status`; the API's handler builds the reply from them.
    """

    code: ClassVar[ErrorCode] = ErrorCode.INTERNAL_ERROR
    http_status: ClassVar[HTTPStatus] = HTTPStatus.INTERNAL_SERVER_ERROR

    def __init__(
        self,
        message: str,
        *,
        params: dict[str, ErrorParam] | None = None,
        field: str | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.params: dict[str, ErrorParam] = dict(params or {})
        self.field = field
