"""The config page's schema fixture is the schema the backend serves, so UI tests see real data."""

import json
from pathlib import Path

from crawlviz.config.runtime_config import RuntimeConfig

FIXTURE = (
    Path(__file__).resolve().parent.parent / "crawler-ui/src/features/config/fixtures/schema.json"
)


def test_schema_fixture_matches_the_runtime_config_schema() -> None:
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fixture == RuntimeConfig.model_json_schema(), (
        "crawler-ui/src/features/config/fixtures/schema.json is out of date: write "
        "RuntimeConfig.model_json_schema() into it and format it with Prettier."
    )
