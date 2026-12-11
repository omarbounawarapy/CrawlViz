"""The `nlp` settings: the section models and the defaults this domain owns.

`crawlviz.config` composes them into `RuntimeConfig` (ADR 7).
"""

from crawlviz.nlp.composite_weights import default_composite_weights
from crawlviz.shared import ConfigSection, settings_field

EMBEDDING_BACKEND: str = "sentence_transformers"
EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
# How often (and at what buffer size) the semantic space is grown from
# newly-scored links; see space_updater.py. Report section 0.12.3
# ("Raffinement iteratif de la base semantique").
FLUSH_INTERVAL_SECONDS: float = 60.0
FLUSH_THRESHOLD: int = 50
BUFFER_MAX_SIZE: int = 500
# Composite NLP score weights, one per link feature signal (composite_weights.py).
NLP_COMPOSITE_WEIGHTS: dict[str, float] = default_composite_weights()


class EmbeddingConfig(ConfigSection):
    """Semantic-space embedding backend (nlp/vector_space.py, nlp/space_updater.py)."""

    backend: str = settings_field(
        EMBEDDING_BACKEND,
        "Embedding backend used to build the crawl's semantic space.",
        "Embeddings",
        "select",
        options=["sentence_transformers"],
        effect="Switching backend changes every similarity score the crawl computes.",
    )
    model_name: str = settings_field(
        EMBEDDING_MODEL,
        "Model identifier passed to the embedding backend.",
        "Embeddings",
        "text",
        effect="A different model gives different vectors, so similarity scores shift.",
    )
    flush_interval_seconds: float = settings_field(
        FLUSH_INTERVAL_SECONDS,
        "Maximum time between semantic-space growth flushes.",
        "Embeddings",
        unit="s",
        gt=0,
        effect=(
            "Longer waits let more scored links accumulate before the space learns from them; "
            "shorter updates it more often."
        ),
    )
    flush_threshold: int = settings_field(
        FLUSH_THRESHOLD,
        "Buffered scored-link count that triggers an early flush.",
        "Embeddings",
        unit="links",
        gt=0,
        effect=(
            "Lower flushes sooner when many links arrive quickly; higher lets the buffer grow "
            "between flushes."
        ),
    )
    buffer_max_size: int = settings_field(
        BUFFER_MAX_SIZE,
        "Upper bound on the flush buffer before backpressure applies.",
        "Embeddings",
        unit="links",
        gt=0,
        effect=(
            "When the buffer is full, the stage that feeds it waits instead of queuing more links."
        ),
    )


class NlpConfig(ConfigSection):
    """NLP composite score (services/nlp_service.py)."""

    composite_weights: dict[str, float] = settings_field(
        dict(NLP_COMPOSITE_WEIGHTS),
        "Feature weights of the composite NLP score (negative subtracts).",
        "NLP",
        "weights",
        effect=(
            "Raising a feature's weight adds more of it to the NLP score; a negative weight lowers"
            " the score."
        ),
    )
    target_top_k: int = settings_field(
        2,
        "Nearest target-basis vectors averaged into target similarity.",
        "NLP",
        "slider",
        unit="",
        step=1,
        ge=1,
        le=10,
        effect=(
            "Averages more reference vectors into each link's topic similarity, so one odd "
            "reference counts for less."
        ),
    )
    cluster_eps: float = settings_field(
        0.3,
        "DBSCAN cosine radius used to find clusters in the semantic space.",
        "NLP",
        advanced=True,
        gt=0.0,
        effect=(
            "A larger radius groups looser neighbours into one cluster, so fewer pages count as "
            "new."
        ),
    )
    cluster_min_samples: int = settings_field(
        2,
        "DBSCAN minimum points per cluster.",
        "NLP",
        advanced=True,
        ge=1,
        effect=(
            "Higher values need more similar pages before a cluster forms, so fewer clusters are "
            "found."
        ),
    )
    link_context_length: int = settings_field(
        100,
        "Characters of surrounding text kept as a link's context.",
        "NLP",
        "slider",
        unit="chars",
        step=10,
        ge=10,
        le=1000,
        effect=(
            "More surrounding text gives each link more to score on, and costs more time and "
            "tokens."
        ),
    )
