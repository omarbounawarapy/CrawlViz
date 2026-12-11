"""The `extract` settings: the section models and the defaults this domain owns.

`crawlviz.config` composes them into `RuntimeConfig` (ADR 7).
"""

from crawlviz.shared import ConfigSection, settings_field


class UrlConfig(ConfigSection):
    """Node identity rules (crawlviz.shared.html_utils: normalize_url). Changing them
    changes which links count as the same page."""

    strip_fragment: bool = settings_field(
        True,
        "Treat /page#a and /page as one page.",
        "URLs",
        "toggle",
        advanced=True,
        effect=(
            "On: links that differ only after # count as one page. Off: each anchor is crawled as "
            "its own page."
        ),
    )
    strip_trailing_slash: bool = settings_field(
        True,
        "Treat /page/ and /page as one page.",
        "URLs",
        "toggle",
        advanced=True,
        effect=(
            "On: a trailing slash does not make a new page. Off: /page and /page/ are crawled "
            "separately."
        ),
    )
