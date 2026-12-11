"""The app's one crawl controller, shared by the run, config and keys routes.

Routes read ``current_crawl.controller`` when they run, never bind it at import, so a test
can install a fresh controller.
"""

from crawlviz.crawl import CrawlController

controller = CrawlController()
