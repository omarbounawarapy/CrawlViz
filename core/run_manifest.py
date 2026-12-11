"""Moved to `crawlviz.runs.run_manifest`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.runs.run_manifest")
