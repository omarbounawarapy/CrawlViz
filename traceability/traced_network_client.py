"""Moved to `crawlviz.shared.traced_network_client`. This alias keeps old imports working until callers move."""  # movetool-shim
import importlib
import sys

sys.modules[__name__] = importlib.import_module("crawlviz.shared.traced_network_client")
