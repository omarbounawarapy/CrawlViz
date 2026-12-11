"""Moved to `crawlviz.telemetry.crawl_state_snapshot`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.telemetry.crawl_state_snapshot")
