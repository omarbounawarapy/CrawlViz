from asyncio import Future
from functools import cached_property
from typing import Any

from .domain import Domain
from .html_utils import build_url
from .link import Link


class Node:
    """A single page in the crawl graph.

    Seed nodes (no parent) get their Domain injected directly and
    synthesize their own Link from the given url. Child nodes inherit
    their domain from the parent and carry the Link that discovered
    them (its anchor text and surrounding context feed the NLP/LLM
    scoring signals -- see nlp/feature_extractor.py).

    Args:
        node_id: This node's identifier, unique within one crawl's Storage.
        link: The Link that discovered this node. Required for child nodes;
            ignored for seed nodes, which synthesize their own from `url`.
        url: Seed URL. Only used when `parent` is None.
        domain: This node's Domain. Only used when `parent` is None; child
            nodes inherit their domain from `parent`.
        parent: The Node this one was discovered from, or None for a seed.
        llm_score: Relevance score assigned by the scoring pipeline, if any.
        priority: Initial crawl priority; refined as scoring/priority events arrive.
    """

    def __init__(
        self,
        node_id: int,
        link: Link | None = None,
        url: str | None = None,
        domain: Domain | None = None,
        parent: "Node | None" = None,
        llm_score: int | None = None,
        priority: float = 0.01,
    ):
        self.id = node_id
        self.llm_score = llm_score
        self.priority = priority

        self.parent = parent
        self.items: dict[str, Any] = {}
        self.links: list[Link] = []
        self.content: str = ""

        # Graph depth
        self.depth = 0 if parent is None else parent.get_depth() + 1

        # Domain resolution: seed nodes get their domain injected directly;
        # child nodes inherit it from their parent.
        self.link: Link
        self.domain: Domain
        if parent is None:
            if url is None or domain is None:
                raise ValueError(f"seed node {node_id} needs a url and a domain")
            self.domain = domain
            self.link = Link(url=url, anchor="", context="")
        else:
            if link is None:
                raise ValueError(f"node {node_id} has a parent but no link")
            self.link = link
            self.domain = parent.get_domain()

    @cached_property
    def ready(self) -> Future[bool]:
        """Resolved once the page is fetched. Made on first use, as it needs a running loop
        and a node does not."""
        return Future()

    # =========================================================
    # COMPARISON (PRIORITY QUEUE)
    # =========================================================
    def __lt__(self, other: "Node") -> bool:
        if not isinstance(other, Node):
            # Lets this participate correctly in heapq/PriorityQueue
            # comparisons against non-Node sentinels (e.g. BasePipeline's
            # shutdown sentinel) instead of crashing with an AttributeError
            # on `other.priority` -- Python falls back to the other side's
            # reflected comparison instead.
            return NotImplemented
        return self.priority < other.priority

    # =========================================================
    # DOMAIN API
    # =========================================================
    def get_domain(self) -> Domain:
        return self.domain

    def get_domain_base_url(self) -> str:
        return self.domain.get_base_url()

    # =========================================================
    # CRAWLER POLICY
    # =========================================================
    def get_link_selector(self) -> str:
        return self.domain.get_link_selector()

    # =========================================================
    # IDENTITY
    # =========================================================
    def get_id(self) -> int:
        return self.id

    # =========================================================
    # GRAPH INFO
    # =========================================================
    def get_depth(self) -> int:
        return self.depth

    # =========================================================
    # CONTENT & EXTRACTION
    # =========================================================
    def set_content(self, content: str) -> None:
        self.content = content

    def add_item(self, item: Any, item_hash: str) -> None:
        self.items[item_hash] = item

    def set_links(self, links: list[Link]) -> None:
        self.links = links

    def get_links(self) -> list[Link]:
        return self.links

    # =========================================================
    # SCORING STATE
    # =========================================================
    def get_llm_score(self) -> int | None:
        return self.llm_score

    def get_priority(self) -> float:
        return self.priority

    def decrease_priority(self, value: float) -> None:
        self.priority -= value

    # =========================================================
    # URL HANDLING
    # =========================================================
    def get_link(self) -> str:
        return self.link.url

    def get_url(self) -> str:
        return self.link.url

    def get_full_url(self) -> str:
        return build_url(self.get_domain_base_url(), self.link.url)

    # =========================================================
    # ASYNC READINESS
    # =========================================================
    def update_state(self) -> None:
        """Mark the node fetched, extracted, filtered and transformed."""
        if not self.ready.done():
            self.ready.set_result(True)

    def fail(self) -> None:
        """Mark the node as permanently unusable so waiters on `ready` wake up
        (with False) instead of waiting forever."""
        if not self.ready.done():
            self.ready.set_result(False)

    # =========================================================
    # DEBUG
    # =========================================================
    def __repr__(self) -> str:
        return (
            f"<Node id={self.id} url={self.get_url()!r} "
            f"depth={self.depth} priority={self.priority}>"
        )

    def __str__(self) -> str:
        return self.__repr__()
