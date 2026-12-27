"""Switching the LLM off once a crawl's semantic space has learned enough.

``SwitchOff`` is a setting of the studies: it asks whether the embeddings can go on alone with
what the LLM has taught the space. From then on the crawl goes on as one whose call budget is
used up: links that would have gone to the LLM are ranked by their embeddings score.
"""

from crawlviz.llm import CallBudget
from crawlviz.nlp import NLPService


class SwitchOff(CallBudget):
    """A call budget that ends when the space has grown by ``learned`` entries.

    Entries are counted from the space the crawl starts with, so 0 never asks about a link and a
    bootstrapped and a cold space are switched off after learning equally much. The space grows
    every few pages, so it can hold more than ``learned`` when the LLM is switched off.
    """

    def __init__(self, learned: int) -> None:
        super().__init__(None)
        if learned < 0:
            raise ValueError(f"learned must not be negative, not {learned}")
        self.learned = learned
        self._nlp: NLPService | None = None
        self._start_size = 0

    def watch(self, nlp: NLPService) -> None:
        """Takes the service that holds the space, before the first page."""
        self._nlp = nlp
        self._start_size = nlp.space_size()

    def take(self, calls: int) -> int:
        if self._nlp is None:
            raise RuntimeError("SwitchOff.watch() must be called before the crawl")
        if self._nlp.space_size() - self._start_size >= self.learned:
            self.limit = self.used  # what it was allowed is what it has used
        return super().take(calls)
