"""The scoring cascade defaults (report section 0.13, "evaluation multi-etapes").

A link's NLP similarity score buckets it into low, mid or high confidence; these values
decide the buckets and how many links of each go on to the LLM. `crawlviz.config` builds
the `scoring_cascade` settings section from them.
"""

NLP_LOW_SCORE_THRESHOLD: float = 0.20
NLP_HIGH_SCORE_THRESHOLD: float = 0.75
# Fraction of the "high confidence" bucket that still gets an LLM call
# rather than being trusted outright -- this is the cascade's cost saving.
HIGH_SCORE_LLM_FRACTION: float = 0.30
# Of that LLM-bound slice, the fraction filled by random sampling (for
# bias correction, report section 0.15.2) rather than top-ranked links.
HIGH_SCORE_RANDOM_FRACTION: float = 0.30
# Fraction of the "low confidence" bucket kept anyway, for exploration.
LOW_SCORE_SAMPLE_FRACTION: float = 0.01
# Percentile bucketing: NLP scores from a sentence-embedding model cluster in
# a narrow band (median ~0.4, max ~0.6), so the fixed thresholds above never
# separate anything. When True, "low"/"high" are the given percentiles of each
# node's own link scores instead. A page with fewer links than
# PERCENTILE_MIN_LINKS drops none and keeps the absolute high threshold.
NLP_PERCENTILE_BUCKETING: bool = True
NLP_LOW_PERCENTILE: float = 20.0
NLP_HIGH_PERCENTILE: float = 75.0
PERCENTILE_MIN_LINKS: int = 10
# Hard cap on links sent to the LLM per node (keeps one prompt well under
# provider token limits). Overflow is kept, ranked by NLP score only.
MAX_LLM_LINKS_PER_NODE: int = 60
