"""The API serves a build of the UI at its own address, and nothing else without the token."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from crawlviz.api.session_token import get_session_token
from crawlviz.app import create_app

LOCAL_API_URL = "http://localhost:8000"
PAGE = "<!doctype html><title>CrawlViz</title>"


@pytest.fixture
def build_dir(tmp_path: Path) -> Path:
    build = tmp_path / "dist"
    (build / "assets").mkdir(parents=True)
    (build / "index.html").write_text(PAGE)
    (build / "assets" / "index-abc123.js").write_text("start()")
    (build / "workspace-light.webp").write_bytes(b"RIFF")
    (tmp_path / "keys.json").write_text("{}")
    return build


@pytest.fixture
def browser(build_dir: Path) -> TestClient:
    """A browser that opens the address: it has no token yet."""
    return TestClient(create_app(build_dir), base_url=LOCAL_API_URL)


def test_the_page_and_its_files_open_without_a_token(browser: TestClient) -> None:
    page = browser.get("/")
    assert (page.status_code, page.text) == (200, PAGE)
    assert page.headers["content-type"].startswith("text/html")

    script = browser.get("/assets/index-abc123.js")
    assert (script.status_code, script.text) == (200, "start()")
    assert "javascript" in script.headers["content-type"]
    assert browser.get("/workspace-light.webp").headers["content-type"] == "image/webp"


def test_only_files_with_a_hash_in_their_name_are_kept_by_the_browser(browser: TestClient) -> None:
    assert "immutable" in browser.get("/assets/index-abc123.js").headers["cache-control"]
    assert browser.get("/").headers["cache-control"] == "no-cache"


@pytest.mark.parametrize("path", ["/status", "/keys", "/config", "/assets/", "/index.html"])
def test_every_other_path_still_needs_the_token(browser: TestClient, path: str) -> None:
    assert browser.get(path).status_code == 401


@pytest.mark.parametrize("path", ["/../keys.json", "/assets/../../keys.json", "/%2e%2e/keys.json"])
def test_no_path_leads_out_of_the_build(browser: TestClient, path: str) -> None:
    token = {"Authorization": f"Bearer {get_session_token()}"}
    assert browser.get(path, headers=token).status_code == 404


def test_the_page_is_refused_under_a_foreign_host_name(build_dir: Path) -> None:
    rebound = TestClient(create_app(build_dir), base_url="http://evil.example:8000")
    assert rebound.get("/").status_code == 421


def test_without_a_build_the_api_answers_its_routes_only(tmp_path: Path) -> None:
    client = TestClient(create_app(tmp_path / "none"), base_url=LOCAL_API_URL)
    assert client.get("/").status_code == 401
    assert client.get("/session").status_code == 200
