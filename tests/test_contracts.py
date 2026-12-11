"""The duck-typed collaborators the pipelines consume match their declared Protocols."""

from crawlviz.events import Annotator, Fetcher, RelevanceScorer
from crawlviz.nlp import NLPService
from crawlviz.shared import NetworkClient, TracedNetworkClient
from services.scoring_service import ScoringService


def test_real_implementations_satisfy_the_contracts():
    assert issubclass(NLPService, RelevanceScorer)
    assert issubclass(ScoringService, Annotator)
    assert issubclass(NetworkClient, Fetcher)
    assert issubclass(TracedNetworkClient, Fetcher)
