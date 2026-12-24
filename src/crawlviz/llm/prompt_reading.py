"""Reads back which links a scoring prompt asked about (`PromptBuilder` writes them)."""

import json
import re

_CANDIDATES = re.compile(r"<untrusted_page_data>\n(\[.*?\])\n</untrusted_page_data>", re.DOTALL)
_URL_PREFIX = re.compile(r"^url_prefix: (\S+)$", re.MULTILINE)


def candidate_urls(prompt: str) -> list[str] | None:
    """The URLs of the prompt's candidate links as it states them, so without the prefix they
    share; None for a prompt that scores no links, or one that was cut short."""
    match = _CANDIDATES.search(prompt)
    if not match:
        return None
    return [candidate["url"] for candidate in json.loads(match.group(1))]


def full_candidate_urls(prompt: str) -> list[str]:
    """The whole URLs of the prompt's candidate links; empty when it scores none."""
    candidates = _CANDIDATES.search(prompt)
    if candidates is None:
        return []
    # Only what comes before the page data is ours; a page could write a prefix line too.
    prefix = _URL_PREFIX.search(prompt, 0, candidates.start())
    start = prefix.group(1) if prefix else ""
    return [start + url for url in candidate_urls(prompt) or []]
