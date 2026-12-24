"""The crawl owns a status board, streams it to the UI and lets a caller opt out."""

import asyncio
import json
from pathlib import Path

from crawlviz.contracts import SubsystemStatus
from crawlviz.crawl import Crawler
from crawlviz.events import NullStatusReporter
from crawlviz.telemetry import StatusBoard
from tests.synthetic_crawl import build_synthetic_crawl

SMALL_BUDGET = 20
CRAWL_TIMEOUT_SECONDS = 60.0


def test_a_crawler_builds_a_status_board_by_default() -> None:
    crawler = Crawler("wikiMD.json")

    assert isinstance(crawler.status_board, StatusBoard)
    assert crawler.status_reporter is crawler.status_board


def test_a_given_board_is_the_crawlers_board() -> None:
    board = StatusBoard()

    assert Crawler("wikiMD.json", status_reporter=board).status_board is board


def test_the_null_reporter_leaves_the_crawler_without_a_board() -> None:
    crawler = Crawler("wikiMD.json", status_reporter=NullStatusReporter())

    assert crawler.status_board is None


async def test_a_crawl_counts_the_pages_it_found_and_fetched(tmp_path: Path) -> None:
    crawler = build_synthetic_crawl(tmp_path, SMALL_BUDGET).crawler
    assert crawler.page_counts() is None

    await asyncio.wait_for(crawler.start(), CRAWL_TIMEOUT_SECONDS)

    counts = crawler.page_counts()
    assert counts is not None
    assert counts["fetched"] == SMALL_BUDGET
    assert counts["found"] >= counts["fetched"]


async def test_a_change_on_the_board_reaches_the_ui_event_log(tmp_path: Path) -> None:
    crawl = build_synthetic_crawl(tmp_path, SMALL_BUDGET)
    crawler = crawl.crawler
    board = crawler.status_board
    assert board is not None

    def report_during_the_crawl(entry: SubsystemStatus) -> None:
        # Pages are fetched while the UI feed runs. A timer could miss that: a crawl of local
        # pages can hold the event loop until it is over.
        if entry.subsystem == "fetch":
            board.remove_listener(report_during_the_crawl)
            # robots.txt is off in this crawl, so no stage reports over this entry.
            board.report("robots", "waiting", "rules_unavailable")

    board.add_listener(report_during_the_crawl)
    await asyncio.wait_for(crawler.start(), CRAWL_TIMEOUT_SECONDS)

    log = crawler.paths.export_dir / crawler.crawl_id / "events.jsonl"
    messages = [json.loads(line) for line in log.read_text().splitlines()]
    sent = [message["entry"] for message in messages if message["type"] == "SUBSYSTEM_STATUS"]
    assert any(
        entry["subsystem"] == "robots"
        and entry["state"] == "waiting"
        and entry["reason"] == "rules_unavailable"
        for entry in sent
    )
