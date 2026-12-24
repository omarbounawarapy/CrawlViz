import json

import numpy as np

from .html_utils import normalize_url


class Link:
    """A single outgoing link extracted from a page, with its anchor text
    and surrounding context.

    `score`, `nlp_vector`, and `_embedding` start unset and are filled in
    by the NLP and scoring pipelines once this link has been evaluated;
    `relevance_type` and `expansions` are filled in from the LLM's
    response (see src/crawlviz/scoring/results_mapper.py).

    Args:
        url: The link's target URL, normalized (no fragment, no trailing slash).
        anchor: The link's visible anchor text.
        context: Nearby page text used as scoring context.
    """

    def __init__(self, url: str, anchor: str, context: str):
        self.url = normalize_url(url)
        self.anchor = anchor
        self.context = context

        # Filled in by nlp_service.py while scoring this link.
        self.score: int | None = None
        self.nlp_vector: dict[str, float] = {}
        self._nlp_score: float = 0.0
        self._embedding: np.ndarray | None = None

        # Filled in by src/crawlviz/scoring/results_mapper.py from the LLM response.
        self.relevance_type: str | None = None
        self.expansions: list[str] = []

    def to_dict(self) -> dict[str, str]:
        return {
            "url": self.url,
            "anchor": self.anchor,
            "context": self.context,
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False)

    def get_url(self) -> str:
        return self.url
