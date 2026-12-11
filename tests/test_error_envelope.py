"""Every error the API reports has one shape: {"error": {"code", "message", "params", "field"}}."""

import logging
from http import HTTPStatus

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api.error_handlers import INTERNAL_ERROR_MESSAGE, install_error_handlers
from crawlviz.api.schemas import ErrorReply
from crawlviz.crawl import CrawlAlreadyRunningError
from crawlviz.shared import CrawlvizError, ErrorCode

SECRET_IN_EXCEPTION = "https://user:sk-live-secret@example.test/v1?key=abc"


class FieldError(CrawlvizError):
    code = ErrorCode.CRAWL_ALREADY_RUNNING
    http_status = HTTPStatus.UNPROCESSABLE_ENTITY


def client() -> TestClient:
    app = FastAPI()
    install_error_handlers(app)

    @app.get("/running")
    async def running() -> None:
        raise CrawlAlreadyRunningError

    @app.get("/field")
    async def field() -> None:
        raise FieldError("Pick a smaller value.", params={"max": 10}, field="fetch.workers")

    @app.get("/api/v2/items/{count}")
    async def items(count: int) -> int:
        return count

    @app.get("/items/{count}")
    async def items_v1(count: int) -> int:
        return count

    @app.get("/bug")
    async def bug() -> None:
        raise RuntimeError(SECRET_IN_EXCEPTION)

    return TestClient(app, raise_server_exceptions=False)


def test_a_domain_error_becomes_its_code_status_and_message() -> None:
    response = client().get("/running")
    assert response.status_code == HTTPStatus.CONFLICT
    assert response.json() == {
        "error": {
            "code": "crawl_already_running",
            "message": "A crawl is already running",
            "params": {},
            "field": None,
        }
    }


def test_params_and_field_reach_the_reply() -> None:
    response = client().get("/field")
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    error = ErrorReply.model_validate(response.json()).error
    assert (error.params, error.field) == ({"max": 10}, "fetch.workers")


def test_an_unexpected_exception_is_logged_and_answered_without_its_text(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.ERROR, logger="crawlviz.api.error_handlers"):
        response = client().get("/bug")
    assert response.status_code == HTTPStatus.INTERNAL_SERVER_ERROR
    assert response.json()["error"] == {
        "code": "internal_error",
        "message": INTERNAL_ERROR_MESSAGE,
        "params": {},
        "field": None,
    }
    assert "sk-live-secret" not in response.text
    [record] = [r for r in caplog.records if r.name == "crawlviz.api.error_handlers"]
    assert record.exc_info is not None
    assert "GET /bug" in record.getMessage()


def test_every_code_is_snake_case() -> None:
    for code in ErrorCode:
        assert code.value == code.name.lower()


def test_a_v2_request_that_does_not_fit_names_its_field() -> None:
    response = client().get("/api/v2/items/many")
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    error = response.json()["error"]
    assert (error["code"], error["field"]) == ("request_invalid", "count")
    assert "many" not in error["message"]


def test_a_v1_request_that_does_not_fit_keeps_the_detail_reply() -> None:
    response = client().get("/items/many")
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["detail"]["errors"][0]["path"] == "path.count"
