"""Frozen-graph benchmark: run traversal policies through the real pipelines
on a graph that never changes, and compare what they fetch.

See benchmark/README.md.
"""

from crawlviz.benchmark.graph import FrozenGraph, synthetic_graph
from crawlviz.benchmark.policies import POLICIES
from crawlviz.benchmark.runner import RunResult, run_policy

__all__ = ["FrozenGraph", "synthetic_graph", "POLICIES", "RunResult", "run_policy"]
