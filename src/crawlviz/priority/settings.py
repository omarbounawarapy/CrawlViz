"""The `priority` settings: the section models and the defaults this domain owns.

`crawlviz.config` composes them into `RuntimeConfig`.
"""

from typing import Any

from pydantic import model_validator

from crawlviz.priority.strategy import DEFAULT_WEIGHTS, WEIGHT_KEYS
from crawlviz.shared import ConfigSection, settings_field


def _weights(name: str) -> Any:
    return settings_field(
        dict(DEFAULT_WEIGHTS[name]),
        f"Feature weights of the '{name}' priority strategy; depth_penalty "
        "lowers the priority of links found deeper in the crawl.",
        "Priority",
        "weights",
        advanced=True,
        effect=(
            "Raising one feature's weight ranks links with more of it higher. Only the proportions "
            "count: raising all of them together changes nothing."
        ),
    )


class PriorityConfig(ConfigSection):
    """Mix of NLP and LLM scores in a link's priority (prioritize_stage.py)."""

    nlp_bias: float = settings_field(
        60,
        "Weight of the NLP score in a link's priority; only its ratio to llm_bias matters.",
        "Priority",
        "split",
        unit="",
        pair="llm_bias",
        ge=0,
        effect=(
            "Raising it lets the cheap similarity score move links up the queue more; only its "
            "ratio to the LLM weight matters."
        ),
    )
    llm_bias: float = settings_field(
        40,
        "Weight of the LLM score in a link's priority; only its ratio to nlp_bias matters.",
        "Priority",
        "split",
        unit="",
        pair="nlp_bias",
        ge=0,
        effect=(
            "Raising it lets the LLM's judgement move links up the queue more; only its ratio to "
            "the NLP weight matters."
        ),
    )

    aggressive_weights: dict[str, float] = _weights("aggressive")
    balanced_weights: dict[str, float] = _weights("balanced")
    exploration_weights: dict[str, float] = _weights("exploration")

    @model_validator(mode="after")
    def _known_weights(self) -> "PriorityConfig":
        for name in DEFAULT_WEIGHTS:
            unknown = set(getattr(self, f"{name}_weights")) - WEIGHT_KEYS
            if unknown:
                raise ValueError(
                    f"The {name} priority strategy weights features the crawler does not have: "
                    f"{', '.join(sorted(unknown))}."
                )
        return self

    @model_validator(mode="after")
    def _positive_sum(self) -> "PriorityConfig":
        if self.nlp_bias + self.llm_bias <= 0:
            raise ValueError("The NLP and LLM shares cannot both be zero.")
        return self
