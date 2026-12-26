"""Settings for tests that build one stage and care about only some of its values."""

from typing import Any

from crawlviz.fetch import FetchConfig

# A page source in memory: no wait between requests and no robots.txt to ask for.
NO_WAIT = FetchConfig(min_delay=0, jitter_max=0, respect_robots=False)

# The scoring stage with fixed cut-offs, no cap on LLM links and one call per page.
# Any: the values are keyword arguments of several types.
FIXED_CUTS: dict[str, Any] = {
    "percentile_bucketing": False,
    "low_percentile": 20.0,
    "high_percentile": 75.0,
    "percentile_min_links": 10,
    "max_llm_links": None,
    "llm_batch_size": None,
    "max_concurrency": 1,
}
