"""/api/v2/runs serves the recorded runs, and names every refusal with a code."""

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from crawlviz.api import runs
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.config import RuntimePaths
from crawlviz.contracts import dump_run_manifest

# Ids of crawls from before the time was written without colons.
OLD_STYLE_ID = "wikiMD-2026-09-15_19:07:41"


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    paths = RuntimePaths.under(tmp_path)
    monkeypatch.setattr(runs, "default_runtime_paths", lambda: paths)
    run_dir = paths.export_dir / OLD_STYLE_ID
    run_dir.mkdir(parents=True)
    (run_dir / "manifest.json").write_text(json.dumps(dump_run_manifest({"seed": 3})))
    (run_dir / "events.jsonl").write_text('{"type": "SNAPSHOT_FULL"}\n')
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(runs.router)
    return TestClient(app, raise_server_exceptions=False)


def test_a_run_is_listed_and_opened(client: TestClient) -> None:
    listed = client.get("/api/v2/runs").json()
    assert (listed["total"], listed["runs"][0]["run_id"]) == (1, OLD_STYLE_ID)

    assert client.get(f"/api/v2/runs/{OLD_STYLE_ID}").json()["manifest"]["seed"] == 3

    events = client.get(f"/api/v2/runs/{OLD_STYLE_ID}/events")
    assert events.headers["content-type"].startswith("application/x-ndjson")
    assert [json.loads(line) for line in events.text.splitlines()] == [{"type": "SNAPSHOT_FULL"}]


def test_a_deleted_run_can_be_restored(client: TestClient) -> None:
    deleted = client.delete(f"/api/v2/runs/{OLD_STYLE_ID}")
    assert deleted.json()["restorable_until"] > 0
    assert client.get("/api/v2/runs").json()["total"] == 0

    assert client.post(f"/api/v2/runs/{OLD_STYLE_ID}/restore").status_code == 200
    assert client.get("/api/v2/runs").json()["total"] == 1


@pytest.mark.parametrize("path", ["nope", "nope/events", "%2e%2e", "..%2f..%2fetc/events"])
def test_an_unknown_run_is_a_404(client: TestClient, path: str) -> None:
    assert client.get(f"/api/v2/runs/{path}").status_code == 404


def test_a_missing_run_answers_with_its_code(client: TestClient) -> None:
    error = client.get("/api/v2/runs/nope").json()["error"]
    assert (error["code"], error["params"]) == ("run_not_found", {"run_id": "nope"})


def test_a_page_larger_than_the_limit_is_refused(client: TestClient) -> None:
    assert client.get("/api/v2/runs", params={"limit": 100_000}).status_code == 422


def test_a_page_of_a_run_is_explained_or_named_as_missing(
    client: TestClient, tmp_path: Path
) -> None:
    run_dir = RuntimePaths.under(tmp_path).export_dir / OLD_STYLE_ID
    seed = {"node_id": "0", "url": "https://x.org/", "parent_id": None}
    (run_dir / "events.jsonl").write_text(json.dumps({"type": "NODE_ADDED", "node": seed}) + "\n")

    explained = client.get(f"/api/v2/runs/{OLD_STYLE_ID}/nodes/0/explanation").json()
    missing = client.get(f"/api/v2/runs/{OLD_STYLE_ID}/nodes/9/explanation")

    assert (explained["step"], explained["url"]) == ("seed", "https://x.org/")
    assert (missing.status_code, missing.json()["error"]["code"]) == (404, "page_not_found")


def test_the_skipped_links_of_a_page_are_served(client: TestClient, tmp_path: Path) -> None:
    run_dir = RuntimePaths.under(tmp_path).export_dir / OLD_STYLE_ID
    seed = {"node_id": "0", "url": "https://x.org/", "parent_id": None, "depth": 0}
    child = {"node_id": "1", "url": "https://x.org/a", "parent_id": "0", "depth": 1}
    messages = [{"type": "NODE_ADDED", "node": node} for node in (seed, child)]
    (run_dir / "events.jsonl").write_text("".join(json.dumps(m) + "\n" for m in messages))

    reply = client.get(f"/api/v2/runs/{OLD_STYLE_ID}/nodes/0/skipped-links").json()
    missing = client.get(f"/api/v2/runs/{OLD_STYLE_ID}/nodes/9/skipped-links")

    assert [(link["url"], link["reason"]) for link in reply["links"]] == [
        ("https://x.org/a", "unfetched_at_stop")
    ]
    assert (missing.status_code, missing.json()["error"]["code"]) == (404, "page_not_found")
