"""The LLM double for offline runs: answers from the prompt alone."""

import json
import re
import zlib
from typing import Any

from crawlviz.llm import LlmContext

# One answer in this many carries an expansion, so the semantic space grows
# during the crawl and later NLP scores depend on it.
EXPANSION_EVERY = 5
SCORE_RANGE = 100

_CANDIDATES = re.compile(r"<untrusted_page_data>\n(\[.*?\])\n</untrusted_page_data>", re.DOTALL)
_EXPANSION_DESCRIPTIONS = ["diabetes insulin glucose", "pancreas care"]


def candidate_urls(prompt: str) -> list[str] | None:
    """The URLs of a scoring prompt's candidate links, or None for any other prompt."""
    match = _CANDIDATES.search(prompt)
    if not match:
        return None
    return [candidate["url"] for candidate in json.loads(match.group(1))]


class ScriptedLlm:
    """Answers expansion and scoring prompts from the prompt alone.

    Each candidate's score is a checksum of its URL, so it is arbitrary but
    identical on every run and every machine.
    """

    async def send(self, context: LlmContext) -> dict[str, Any]:
        urls = candidate_urls(context.get_prompt())
        if urls is None:
            return {"target": "pin topic", "descriptions": _EXPANSION_DESCRIPTIONS}
        results = []
        for url in urls:
            checksum = zlib.crc32(url.encode())
            results.append(
                {
                    "url": url,
                    "score": checksum % SCORE_RANGE,
                    "relevance_type": "direct",
                    "expansions": [f"insulin {url}"] if checksum % EXPANSION_EVERY == 0 else [],
                }
            )
        return {"results": results}
