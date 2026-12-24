"""How long one LLM request may take. A model on the operator's machine gets longer."""

import math
from dataclasses import dataclass

from .endpoints import KEYLESS_PROVIDERS

# Longest wait for one HTTP attempt; reasoning models can take tens of seconds.
DEFAULT_TIMEOUT_SECONDS = 60.0
# A local model may first be loaded from disk, and then answers at the speed of the machine.
LOCAL_TIMEOUT_SECONDS = 300.0


@dataclass(frozen=True)
class RequestTimeouts:
    """Seconds for one HTTP attempt, to a hosted provider and to a local model."""

    hosted: float = DEFAULT_TIMEOUT_SECONDS
    local: float = LOCAL_TIMEOUT_SECONDS

    def __post_init__(self) -> None:
        for seconds in (self.hosted, self.local):
            if not 0 < seconds < math.inf:
                raise ValueError(f"timeout_seconds must be a positive number, not {seconds}")

    @classmethod
    def from_settings(cls, llm_seconds: float | None, page_seconds: float) -> "RequestTimeouts":
        """The LLM setting for every provider. Without it a hosted one has the page timeout."""
        if llm_seconds is not None:
            return cls(llm_seconds, llm_seconds)
        return cls(hosted=page_seconds)

    def for_provider(self, provider: str) -> float:
        return self.local if provider in KEYLESS_PROVIDERS else self.hosted

    @property
    def longest(self) -> float:
        """For the HTTP client that serves every provider."""
        return max(self.hosted, self.local)
