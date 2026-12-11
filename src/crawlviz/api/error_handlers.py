"""One handler turns every error the API reports into the `ErrorReply` shape.

A `CrawlvizError` raised by a domain becomes its own code, status and message. A request
that does not fit a ``/api/v2`` route becomes ``request_invalid`` with the first field it is
about; version 1 routes keep their ``{"detail": {"errors"}}`` reply. Any other exception
is a bug: it is logged with its traceback (the log line carries ``crawl_id`` and
``trace_id`` when they are bound) and the reply is ``internal_error`` with no exception
text, which could hold URLs, keys or page content.
"""

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.config_support import request_validation_response, validation_errors
from crawlviz.api.schemas import ErrorBody, ErrorReply
from crawlviz.shared import CrawlvizError, ErrorCode

logger = logging.getLogger(__name__)

INTERNAL_ERROR_MESSAGE = (
    "Something went wrong inside CrawlViz. The details are in the server log; "
    "try again, and report it if it happens again."
)


def error_response(status: HTTPStatus, body: ErrorBody) -> JSONResponse:
    """The JSON reply for one error."""
    return JSONResponse(status_code=status, content=ErrorReply(error=body).model_dump(mode="json"))


async def crawlviz_error_response(_request: Request, exc: Exception) -> JSONResponse:
    """The reply for an error a domain raised on purpose."""
    if not isinstance(exc, CrawlvizError):
        raise exc
    body = ErrorBody(code=exc.code, message=exc.message, params=exc.params, field=exc.field)
    return error_response(exc.http_status, body)


# Where a request error happened; the field path the UI highlights starts after it.
REQUEST_PARTS = frozenset({"body", "query", "path", "header", "cookie"})


def _field_path(path: str) -> str:
    part, _, rest = path.partition(".")
    return rest if part in REQUEST_PARTS and rest else path


async def request_invalid_response(request: Request, exc: Exception) -> JSONResponse:
    """A request that does not fit its route. The submitted values are never echoed: they
    can hold a key."""
    if not isinstance(exc, RequestValidationError):
        raise exc
    if not request.url.path.startswith(API_V2_PREFIX):
        return await request_validation_response(request, exc)
    problems = [{**e, "path": _field_path(e["path"])} for e in validation_errors(exc)]
    listed = "; ".join(f"{p['path']}: {p['message']}" for p in problems)
    body = ErrorBody(
        code=ErrorCode.REQUEST_INVALID,
        message=f"The request is not valid: {listed}. Correct it and send it again.",
        field=problems[0]["path"] if problems else None,
    )
    return error_response(HTTPStatus.UNPROCESSABLE_ENTITY, body)


async def unexpected_error_response(request: Request, exc: Exception) -> JSONResponse:
    """The reply for an exception nobody expected: logged in full, answered with no detail."""
    logger.error(
        "Unexpected error while answering %s %s",
        request.method,
        request.url.path,
        exc_info=exc,
    )
    body = ErrorBody(code=ErrorCode.INTERNAL_ERROR, message=INTERNAL_ERROR_MESSAGE)
    return error_response(HTTPStatus.INTERNAL_SERVER_ERROR, body)


def install_error_handlers(app: FastAPI) -> None:
    """Register the handlers on the app."""
    app.add_exception_handler(CrawlvizError, crawlviz_error_response)
    app.add_exception_handler(RequestValidationError, request_invalid_response)
    app.add_exception_handler(Exception, unexpected_error_response)
