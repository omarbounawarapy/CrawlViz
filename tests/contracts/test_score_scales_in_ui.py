"""The UI shows every score with the factors of `crawlviz.scoring`, kept in a file of its own."""

import json
from pathlib import Path

from crawlviz.scoring import SCORE_DISPLAY_FACTORS

UI_SCALES = Path(__file__).parents[2] / "crawler-ui" / "src" / "shared" / "lib" / "scoreScales.json"


def test_the_ui_uses_the_display_factors_of_the_backend() -> None:
    assert json.loads(UI_SCALES.read_text(encoding="utf-8")) == SCORE_DISPLAY_FACTORS
