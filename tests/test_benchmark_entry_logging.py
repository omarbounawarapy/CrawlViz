"""The benchmark commands that use API keys set up logging first, so their log lines go
through the redaction filter like the app's do."""

import os
import subprocess
import sys

import pytest

KEY_USING_COMMANDS = [
    "crawlviz.benchmark",
    "crawlviz.benchmark.label",
    "crawlviz.benchmark.label_graph",
]


@pytest.mark.parametrize("module", KEY_USING_COMMANDS)
def test_a_key_using_command_configures_logging_before_anything_else(module: str) -> None:
    # An invalid log format makes configure_logging refuse at once, so the refusal shows that
    # the command called it before parsing arguments or touching the keys file.
    env = {**os.environ, "CRAWLVIZ_LOG_FORMAT": "not-a-format"}

    result = subprocess.run(
        [sys.executable, "-m", module, "--help"],
        capture_output=True,
        text=True,
        env=env,
        timeout=120,
        check=False,
    )

    assert result.returncode != 0
    assert "CRAWLVIZ_LOG_FORMAT must be" in result.stderr
