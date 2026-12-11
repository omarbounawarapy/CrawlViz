"""Moved to `crawlviz.nlp.expansion_context`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.nlp.expansion_context")
