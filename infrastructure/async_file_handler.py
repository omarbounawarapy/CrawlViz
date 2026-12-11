"""Moved to `crawlviz.shared.async_file_handler`. This alias keeps old imports working until callers move."""  # movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.shared.async_file_handler")
