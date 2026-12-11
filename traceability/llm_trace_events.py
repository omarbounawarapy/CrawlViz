"""Moved to `crawlviz.shared.llm_trace_events`. This alias keeps old imports working until callers move."""  # movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.shared.llm_trace_events")
