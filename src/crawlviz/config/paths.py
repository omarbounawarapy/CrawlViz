"""Filesystem roots a crawl reads and writes.

One frozen object instead of cwd-relative strings scattered across
pipelines, so a test (or a second deployment) can point a whole crawl at
a temporary directory with ``RuntimePaths.under(tmp_path)``.
"""

import shutil
from dataclasses import dataclass
from pathlib import Path

from crawlviz.config.config import (
    BUNDLED_TEMPLATES_DIR,
    DATA_DIR,
    EXPORT_DIR_NAME,
    EXPORT_PATH,
    ITEMS_DB_NAME,
    ITEMS_DB_PATH,
    SPACE_STORE_DIR,
    TEMPLATES_DIR,
    TEMPLATES_DIR_NAME,
)

LOG_DIR_NAME = "logs"
DEBUG_DIR_NAME = "debug"
KEYS_FILE_NAME = "keys.json"
LLM_PRICES_FILE_NAME = "llm_prices.json"
SETTINGS_FILE_NAME = "settings.json"
PRESETS_DIR_NAME = "presets"


@dataclass(frozen=True)
class RuntimePaths:
    items_db: Path = ITEMS_DB_PATH
    export_dir: Path = EXPORT_PATH
    log_dir: Path = DATA_DIR / LOG_DIR_NAME
    debug_dir: Path = DATA_DIR / DEBUG_DIR_NAME
    space_store_dir: Path = DATA_DIR / SPACE_STORE_DIR
    keys_file: Path = DATA_DIR / KEYS_FILE_NAME
    llm_prices_file: Path = DATA_DIR / LLM_PRICES_FILE_NAME
    settings_file: Path = DATA_DIR / SETTINGS_FILE_NAME
    presets_dir: Path = DATA_DIR / PRESETS_DIR_NAME
    templates_dir: Path = TEMPLATES_DIR

    @classmethod
    def under(cls, root: Path, **overrides: Path) -> "RuntimePaths":
        """Every path inside ``root``, blueprints included, so nothing written through them
        reaches the project. Pass ``templates_dir=TEMPLATES_DIR`` to read the bundled ones."""
        root = Path(root)
        base = {
            "items_db": root / ITEMS_DB_NAME,
            "export_dir": root / EXPORT_DIR_NAME,
            "log_dir": root / LOG_DIR_NAME,
            "debug_dir": root / DEBUG_DIR_NAME,
            "space_store_dir": root / SPACE_STORE_DIR,
            "keys_file": root / KEYS_FILE_NAME,
            "llm_prices_file": root / LLM_PRICES_FILE_NAME,
            "settings_file": root / SETTINGS_FILE_NAME,
            "presets_dir": root / PRESETS_DIR_NAME,
            "templates_dir": root / TEMPLATES_DIR_NAME,
        }
        return cls(**{**base, **overrides})


def default_runtime_paths() -> RuntimePaths:
    return RuntimePaths()


def prepare_templates_dir(
    templates_dir: Path = TEMPLATES_DIR, bundled: Path = BUNDLED_TEMPLATES_DIR
) -> None:
    """Start a new blueprints folder with the bundled ones. An existing folder is left alone,
    so a bundled blueprint the user deleted does not come back."""
    if not templates_dir.exists():
        shutil.copytree(bundled, templates_dir)
