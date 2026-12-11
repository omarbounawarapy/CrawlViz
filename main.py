"""Moved to `crawlviz.app`; `uvicorn main:app` keeps working until every caller moves."""

from crawlviz.app import app

__all__ = ["app"]
