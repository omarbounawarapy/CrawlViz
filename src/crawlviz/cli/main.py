"""The arguments of `crawlviz`, and which function answers each command."""

import argparse
import json
import os
import sys
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import get_args

from crawlviz.cli.backend_status import (
    DEFAULT_BACKEND_URL,
    BackendUnavailableError,
    fetch_status,
)
from crawlviz.cli.exit_codes import ExitCode
from crawlviz.cli.recorded_runs import NothingToExportError, export_run, run_table
from crawlviz.cli.run_crawl import parse_overrides, run_crawl
from crawlviz.config import default_runtime_paths
from crawlviz.runs import RunStore
from crawlviz.shared import LOG_FORMAT_ENV_VAR, LOG_LEVEL_ENV_VAR, CrawlvizError, configure_logging
from crawlviz.storage import ExportFormat

DEFAULT_RUNS_SHOWN = 20
EXIT_CODE_HELP = """exit codes:
  0  done
  1  the crawl started and then failed
  2  wrong arguments, or something the command needs is missing
  3  the crawl was stopped before its end"""


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    command: Callable[[argparse.Namespace], ExitCode] = args.command
    try:
        # People read this output, so only what needs attention is logged unless they ask.
        configure_logging(
            os.environ.get(LOG_FORMAT_ENV_VAR, "text"), os.environ.get(LOG_LEVEL_ENV_VAR, "WARNING")
        )
        return command(args)
    except BrokenPipeError:
        # The reader, such as `head`, has seen enough. Python would complain again at exit.
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        return ExitCode.OK
    except CrawlvizError as exc:
        problem = exc.message
    except (BackendUnavailableError, NothingToExportError, ValueError, OSError) as exc:
        problem = str(exc)
    print(f"crawlviz: {problem}", file=sys.stderr)
    return ExitCode.REFUSED


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="crawlviz",
        description="Run crawls and read their results without the browser.",
        epilog=EXIT_CODE_HELP,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    commands = parser.add_subparsers(required=True, metavar="command")

    run = commands.add_parser("run", help="crawl a blueprint and print the run's id")
    run.add_argument("blueprint", help="name of a blueprint file, with or without .json")
    run.add_argument("--seed", type=int, help="random seed; one is drawn and recorded without it")
    run.add_argument(
        "--set",
        action="append",
        default=[],
        metavar="SECTION.SETTING=VALUE",
        help="a setting for this run only, such as fetch.min_delay=2; can be repeated",
    )
    run.set_defaults(command=_run)

    status = commands.add_parser("status", help="what the crawl of a running backend is doing")
    status.add_argument("--url", default=DEFAULT_BACKEND_URL, help="address of the backend")
    status.add_argument("--json", action="store_true", help="print the whole reply as JSON")
    status.set_defaults(command=_status)

    runs = commands.add_parser("runs", help="list the recorded runs, newest first")
    runs.add_argument("--limit", type=int, default=DEFAULT_RUNS_SHOWN, help="how many to list")
    runs.add_argument("--json", action="store_true", help="print one JSON object a line")
    runs.set_defaults(command=_runs)

    export = commands.add_parser("export", help="write the records a run extracted")
    export.add_argument("run", help="the run's id, as `crawlviz runs` lists it")
    export.add_argument("--format", choices=get_args(ExportFormat), default="csv")
    export.add_argument("--dataset", help="needed only when the run filled more than one")
    export.add_argument("--output", type=Path, help="file to write; the terminal without it")
    export.set_defaults(command=_export)
    return parser


def _run(args: argparse.Namespace) -> ExitCode:
    return run_crawl(args.blueprint, parse_overrides(args.set), args.seed)


def _status(args: argparse.Namespace) -> ExitCode:
    status = fetch_status(args.url)
    if args.json:
        print(json.dumps(status))
        return ExitCode.OK
    pages = status["pages"]
    print(status["state"] + (f"  {status['crawl_id']}" if status["crawl_id"] else ""))
    if pages is not None:
        print(f"{pages['fetched']} pages fetched, {pages['found']} found")
    return ExitCode.OK


def _runs(args: argparse.Namespace) -> ExitCode:
    runs = RunStore(default_runtime_paths().export_dir).list_runs(limit=args.limit).runs
    _write(run_table(runs) if not args.json else (run.model_dump_json() for run in runs))
    return ExitCode.OK


def _export(args: argparse.Namespace) -> ExitCode:
    lines = export_run(default_runtime_paths(), args.run, args.format, args.dataset)
    if args.output is None:
        sys.stdout.writelines(lines)
        sys.stdout.flush()
    else:
        # newline="": the lines carry their own endings, which CSV fixes.
        with args.output.open("w", encoding="utf-8", newline="") as file:
            file.writelines(lines)
    return ExitCode.OK


def _write(lines: Iterable[str]) -> None:
    for line in lines:
        print(line)
    sys.stdout.flush()
