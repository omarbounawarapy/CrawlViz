"""Moved to `crawlviz.config.blueprint_translator`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.config.blueprint_translator")
