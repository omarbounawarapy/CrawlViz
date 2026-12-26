"""`crawlviz run`: one crawl in this process, started and stopped as the API does it."""

import asyncio
import json
import signal
import sys
from typing import Any

from crawlviz.api.crawl_launcher import CrawlRequest, launch_crawl, prepare_crawl
from crawlviz.cli.exit_codes import ExitCode
from crawlviz.config import prepare_templates_dir
from crawlviz.config.template_names import TEMPLATE_SUFFIX
from crawlviz.crawl import CrawlController

PROGRESS_SECONDS = 10
STOP_SIGNALS = (signal.SIGINT, signal.SIGTERM)

EXIT_CODES = {
    "finished": ExitCode.OK,
    "stopped": ExitCode.STOPPED,
    "failed": ExitCode.CRAWL_FAILED,
}

Overrides = dict[str, Any]  # Any: a partial RuntimeConfig as JSON


def parse_overrides(assignments: list[str]) -> Overrides:
    """``["fetch.min_delay=2"]`` as nested settings. A value is JSON, or else plain text.

    Raises:
        ValueError: If an assignment is not ``section.setting=value``, or two contradict.
    """
    overrides: Overrides = {}
    for assignment in assignments:
        path, equals, text = assignment.partition("=")
        *sections, name = path.split(".")
        if not equals or not sections or not all([*sections, name]):
            raise ValueError(
                f"{assignment!r} is not a setting. Write it as section.setting=value, "
                "for example fetch.min_delay=2."
            )
        target = overrides
        for section in sections:
            target = target.setdefault(section, {})
            if not isinstance(target, dict):
                raise ValueError(f"{assignment!r} sets a part of a setting that has a value.")
        target[name] = _parse_value(text)
    return overrides


def _parse_value(text: str) -> object:
    try:
        value: object = json.loads(text)
    except json.JSONDecodeError:
        return text
    return value


def run_crawl(blueprint: str, overrides: Overrides, seed: int | None) -> ExitCode:
    """Crawl until the end, a failure or a stop signal, and print the run's id.

    Raises:
        CrawlvizError: If the crawl cannot start.
    """
    prepare_templates_dir()
    file = blueprint if blueprint.endswith(TEMPLATE_SUFFIX) else blueprint + TEMPLATE_SUFFIX
    return asyncio.run(_crawl(CrawlRequest(file, overrides or None, seed)))


async def _crawl(request: CrawlRequest) -> ExitCode:
    controller = CrawlController()
    crawl_id = launch_crawl(controller, await prepare_crawl(controller, request))
    loop = asyncio.get_running_loop()

    def stop() -> None:
        _say("Stopping. Press Ctrl-C again to quit at once.")
        controller.begin_stop(crawl_id)
        for stop_signal in STOP_SIGNALS:
            loop.remove_signal_handler(stop_signal)

    for stop_signal in STOP_SIGNALS:
        loop.add_signal_handler(stop_signal, stop)
    _say(f"Crawling {request.template_name} as {crawl_id}. Press Ctrl-C to stop.")
    await _follow(controller)

    outcome = controller.last_outcome
    if outcome is None or outcome.state == "failed":
        _say(outcome.message if outcome and outcome.message else "The crawl failed.")
        return ExitCode.CRAWL_FAILED
    print(crawl_id)
    fetched = outcome.pages["fetched"] if outcome.pages is not None else 0
    _say(f"Crawl {outcome.state}: {fetched} pages fetched.")
    return EXIT_CODES[outcome.state]


async def _follow(controller: CrawlController) -> None:
    """Report the page counts until the crawl has ended."""
    task = controller.task
    while task is not None and not task.done():
        await asyncio.wait({task}, timeout=PROGRESS_SECONDS)
        pages = controller.status().pages
        if not task.done() and pages is not None:
            _say(f"{pages['fetched']} pages fetched, {pages['found']} found")
    if controller.stop_task is not None:
        await controller.stop_task


def _say(text: str) -> None:
    """Progress goes to stderr, so stdout holds only the run's id."""
    print(text, file=sys.stderr, flush=True)
