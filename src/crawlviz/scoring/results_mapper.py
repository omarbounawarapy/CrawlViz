from typing import Any

from crawlviz.llm import VALID_RELEVANCE_TYPES, Outcomes, ScoredLink, parse_scored_link
from crawlviz.shared import Link


class ResultMapper:
    """Maps raw LLM scoring output back onto Link objects.

    Expected LLM output format::

        {
            "https://example.com/page": {
                "score": 85,
                "relevance_type": "direct",
                "expansions": ["sentence1", "sentence2"]
            },
            ...
        }
    """

    VALID_RELEVANCE_TYPES = VALID_RELEVANCE_TYPES

    def __init__(self) -> None:
        # scored, missing, malformed_entry, malformed_response
        self.outcomes = Outcomes()

    def map_results(self, results: object, links: list[Link]) -> list[Link]:
        """Apply LLM scoring results to `links` in place.

        A link not in `results` was not judged: it keeps the score it had (None the first
        time), so it is ranked on its NLP features alone and not as if it were worthless.

        Returns:
            The same `links` list, mutated.
        """
        if not results or not isinstance(results, dict):
            self.outcomes["malformed_response"] += 1
            return links

        for link in links:
            entry = results.get(link.url)
            if entry is None:
                self.outcomes["missing"] += 1
                link.expansions = []
                continue
            self._apply(link, entry)

        return links

    def map_partial(self, results: object, links: list[Link]) -> list[Link]:
        """Apply LLM scoring results only to links present in `results`.

        Links missing from `results` are left untouched.
        """
        if not results or not isinstance(results, dict):
            if results is not None and results != {}:
                self.outcomes["malformed_response"] += 1
            return links

        url_index = {link.url: link for link in links}

        for url, entry in results.items():
            link = url_index.get(url)
            if link is None:
                continue
            self._apply(link, entry)

        return links

    def _apply(self, link: Link, entry: Any) -> None:
        parsed = parse_scored_link(entry)
        if parsed is None:
            self.outcomes["malformed_entry"] += 1
            link.relevance_type = "ambiguous"
            link.expansions = []
            return
        self.outcomes["scored"] += 1
        link.score = parsed.score
        link.relevance_type = parsed.relevance_type
        link.expansions = parsed.expansions

    # =========================================================
    # FIELD PARSERS
    # =========================================================

    def _parse_score(self, raw: Any) -> int:
        return ScoredLink(score=raw).score

    def _parse_relevance_type(self, raw: Any) -> str:
        return ScoredLink(relevance_type=raw).relevance_type

    def _parse_expansions(self, raw: Any) -> list[str]:
        return ScoredLink(expansions=raw).expansions
