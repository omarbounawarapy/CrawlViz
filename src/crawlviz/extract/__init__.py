"""Reading pages: link and item extraction, URL canonicalisation, link filtering and the
blueprint's transforms.

Other areas import from `crawlviz.extract`, never from a module inside it (ARCH-2).
"""

from .canonicalize_stage import CanonicalizeStage
from .extract_stage import ExtractStage
from .filter_stage import FilterStage
from .item_extractor import (
    ContainerStrategy,
    DocumentStrategy,
    FieldExtractor,
    FieldNormalizer,
    ItemExtractor,
)
from .links_extractor import LinkExtractor
from .schema_proposal import ExtractionProposal, FieldProposer
from .settings import UrlConfig
from .transform_stage import MAX_REGEX_INPUT_CHARS, TransformStage

__all__ = [
    "MAX_REGEX_INPUT_CHARS",
    "CanonicalizeStage",
    "ContainerStrategy",
    "DocumentStrategy",
    "ExtractStage",
    "ExtractionProposal",
    "FieldExtractor",
    "FieldNormalizer",
    "FieldProposer",
    "FilterStage",
    "ItemExtractor",
    "LinkExtractor",
    "TransformStage",
    "UrlConfig",
]
