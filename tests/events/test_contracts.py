"""The duck-typed collaborators the pipelines consume match their declared Protocols."""

from crawlviz.events import Annotator, Fetcher, RelevanceScorer
from crawlviz.nlp import NLPService
from crawlviz.scoring import ScoringService
from crawlviz.shared import NetworkClient, TracedNetworkClient


def test_real_implementations_satisfy_the_contracts() -> None:
    assert issubclass(NLPService, RelevanceScorer)
    assert issubclass(ScoringService, Annotator)
    assert issubclass(NetworkClient, Fetcher)
    assert issubclass(TracedNetworkClient, Fetcher)
