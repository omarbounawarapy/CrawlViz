"""Moved to `crawlviz.api.benchmark_audit_score`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.api.benchmark_audit_score")
