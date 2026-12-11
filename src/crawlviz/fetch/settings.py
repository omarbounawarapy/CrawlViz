"""Defaults the fetch stage owns; `crawlviz.config` builds its settings from them."""

# Identify the crawler honestly. The project page is the default contact; an operator
# crawling live sites should set their own (a web or email address, see
# src/crawlviz/config/user_agent.py).
DEFAULT_USER_AGENT = "CrawlViz/1.0 (+https://github.com/omarbounawarapy/crawlviz)"
