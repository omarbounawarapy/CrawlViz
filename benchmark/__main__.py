"""Moved to `crawlviz.benchmark`; `python -m benchmark` runs it until callers move."""

# movetool-shim
import runpy

runpy.run_module("crawlviz.benchmark", run_name="__main__", alter_sys=True)
