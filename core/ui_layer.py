"""Moved to `crawlviz.crawl.ui_layer`.

This alias keeps old imports working until callers move.
"""

# movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.crawl.ui_layer")
