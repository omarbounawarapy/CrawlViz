"""What the embedding model and the semantic space tell the crawl's status board.

``NlpStatus`` turns the steps of ``NLPService.start`` into reports. A failed step is reported
and left to the caller to raise: the board says what failed, the crawl still ends.
"""

from crawlviz.contracts import EmbedderFacts, SpaceFacts
from crawlviz.events import StatusReporter
from crawlviz.nlp.embedding_engine import BaseEmbeddingEngine


class NlpStatus:
    """Reports the ``embedder`` and ``space`` subsystems of one crawl."""

    def __init__(self, reporter: StatusReporter, engine: BaseEmbeddingEngine) -> None:
        self._reporter = reporter
        self._engine = engine
        self._loaded_from_store: bool | None = None

    def model_loading(self) -> None:
        self._reporter.report("embedder", "starting", "loading_model", self._embedder_facts())
        self._reporter.report("space", "waiting", "waiting_for_embedder")

    def model_ready(self, dimensions: int) -> None:
        self._reporter.report("embedder", "ready", None, self._embedder_facts(dimensions))

    def model_failed(self, error: Exception) -> None:
        # The model is only ever read from this machine, so a file error means it is not here.
        reason = "model_missing" if isinstance(error, OSError) else "load_failed"
        self._reporter.report("embedder", "failed", reason, self._embedder_facts())

    def space_starting(self, *, from_store: bool) -> None:
        self._loaded_from_store = from_store
        reason = "loading_saved" if from_store else "building"
        self._reporter.report("space", "starting", reason, SpaceFacts(loaded_from_store=from_store))

    def space_ready(self, vectors: int) -> None:
        """The space can be used, or has grown to ``vectors``."""
        facts = SpaceFacts(vectors=vectors, loaded_from_store=self._loaded_from_store)
        self._reporter.report("space", "ready", None, facts)

    def space_failed(self) -> None:
        facts = SpaceFacts(loaded_from_store=self._loaded_from_store)
        self._reporter.report("space", "failed", "build_failed", facts)

    def _embedder_facts(self, dimensions: int | None = None) -> EmbedderFacts:
        return EmbedderFacts(
            model=self._engine.model_name, device=self._engine.device, dimensions=dimensions
        )
