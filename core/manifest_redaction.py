"""Moved to `crawlviz.runs.manifest_redaction`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.runs.manifest_redaction")
