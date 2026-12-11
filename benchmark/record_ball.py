"""Moved to `crawlviz.benchmark.record_ball`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.benchmark.record_ball")
