"""Moved to `crawlviz.llm.traced_llm_handler`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.llm.traced_llm_handler")
