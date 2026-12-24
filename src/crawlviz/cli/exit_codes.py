"""What the exit code of `crawlviz` means."""

from enum import IntEnum


class ExitCode(IntEnum):
    OK = 0
    # The crawl started and then failed.
    CRAWL_FAILED = 1
    # Wrong arguments, or something the command needs is missing; argparse uses 2 as well.
    REFUSED = 2
    # The crawl was stopped with Ctrl-C or a termination signal before its end.
    STOPPED = 3
