"""Moved to `crawlviz.config.runtime_config`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.config.runtime_config")
