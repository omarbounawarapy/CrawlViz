"""Link-scoring policies. Each one is a ``RelevanceScorer`` (see
src/crawlviz/events/stage_contracts.py): it writes ``_nlp_score`` and ``nlp_vector`` on every
link. The benchmark ranks the frontier by ``_nlp_score`` alone (strategy
``rank_by_nlp_score``), so a policy is judged on its own scores, not on the
depth penalty and weights in src/crawlviz/priority/strategy.py.

Equal scores keep first-in-first-out order, so a constant score is BFS.
"""

import random

from crawlviz.benchmark.graph import BASE_URL, TOPIC_TERMS, CrawlSite, FrozenGraph
from crawlviz.shared import Link, Node


class _Policy:
    def __init__(self, graph: CrawlSite, seed: int):
        self.rng = random.Random(f"policy:{seed}")
        self.terms = set(graph.terms or TOPIC_TERMS)

    def score(self, link: Link, parent: Node) -> float:
        raise NotImplementedError

    async def score_links(self, links: list[Link], parent: Node) -> list[Link]:
        for link in links:
            link._nlp_score = round(self.score(link, parent), 6)
            link.nlp_vector = {"target_similarity": link._nlp_score}
        return links

    async def update_space(self, links: list[Link]) -> None:
        pass


class Bfs(_Policy):
    def score(self, link: Link, parent: Node) -> float:
        return 0.0


class RandomOrder(_Policy):
    def score(self, link: Link, parent: Node) -> float:
        return self.rng.random()


class AnchorLexical(_Policy):
    """Share of the anchor's words that are topic words. Needs no model."""

    def score(self, link: Link, parent: Node) -> float:
        terms = self.terms
        words = link.anchor.lower().split()
        return sum(w in terms for w in words) / len(words) if words else 0.0


class Oracle(_Policy):
    """Knows the graded label of every target and ranks by it: direct targets
    before neighbourhood pages before the rest. A ceiling, not a contender."""

    def __init__(self, graph: CrawlSite, seed: int):
        super().__init__(graph, seed)
        if not isinstance(graph, FrozenGraph):
            raise TypeError("the oracle ranks by a recorded graph's labels; give it a FrozenGraph")
        self.graph = graph

    def score(self, link: Link, parent: Node) -> float:
        name = link.url.rsplit("/", 1)[1]
        return self.graph.label(name) / 2 if name in self.graph.pages else 0.0


POLICIES: dict[str, type[_Policy]] = {
    "bfs": Bfs,
    "random": RandomOrder,
    "anchor_lexical": AnchorLexical,
    "oracle": Oracle,
}
assert BASE_URL  # policies see URLs under graph.BASE_URL
