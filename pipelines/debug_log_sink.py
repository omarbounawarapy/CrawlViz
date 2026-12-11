"""Moved to `crawlviz.telemetry.debug_log_sink`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.telemetry.debug_log_sink")
