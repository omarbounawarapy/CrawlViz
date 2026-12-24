"""The `llm` settings: the section models and the defaults this domain owns.

`crawlviz.config` composes them into `RuntimeConfig`.
"""

from typing import Annotated

from pydantic import AfterValidator, ConfigDict, model_validator

from crawlviz.llm.endpoints import default_llm_endpoints
from crawlviz.llm.prompts import SCORING_RULES, SCORING_SYSTEM_PROMPT, STRATEGIES
from crawlviz.shared import ConfigSection, settings_field, url_carries_credentials

# Request URL per provider, the defaults the provider adapters use.
LLM_DEFAULT_ENDPOINTS: dict[str, str] = default_llm_endpoints()


class LlmConfig(ConfigSection):
    """Request parameters shared by every LLM provider call."""

    max_calls_per_crawl: int | None = settings_field(
        None,
        "Total LLM calls one crawl may make; empty means no cap.",
        "LLM",
        unit="calls",
        ge=1,
        effect=(
            "At the cap the crawl keeps going, but links the LLM would have judged are scored on "
            "NLP alone."
        ),
    )
    max_tokens_per_crawl: int | None = settings_field(
        None,
        "Total LLM tokens, read and written, one crawl may use; empty means no cap.",
        "LLM",
        unit="tokens",
        ge=1,
        effect=(
            "At the cap the crawl keeps going without the LLM. Calls already sent still finish, "
            "so the total can end a little above it."
        ),
    )
    max_cost_usd_per_crawl: float | None = settings_field(
        None,
        "Estimated cost one crawl may reach; empty means no cap.",
        "LLM",
        unit="USD",
        gt=0.0,
        effect=(
            "At the cap the crawl keeps going without the LLM. The estimate uses the prices in "
            "llm_prices.json, so a crawl cannot start while its model has no price there."
        ),
    )
    max_tokens: int | None = settings_field(
        None,
        "Completion token cap; empty uses the provider default.",
        "LLM",
        unit="tokens",
        ge=1,
        effect="Caps how long each LLM reply can be; a cap that is too low cuts replies short.",
    )
    temperature: float | None = settings_field(
        None,
        "Sampling temperature; empty uses the provider default.",
        "LLM",
        unit="",
        ge=0.0,
        le=2.0,
        effect=(
            "Higher values make the LLM's judgements vary more between calls; lower values make "
            "them more repeatable."
        ),
    )
    request_timeout_seconds: float | None = settings_field(
        None,
        "Longest wait for one LLM reply; empty gives a local model 5 minutes and any other "
        "provider the page timeout.",
        "LLM",
        unit="s",
        gt=0.0,
        effect=(
            "Raise it when a slow model runs out of time. A call that takes longer counts as "
            "failed."
        ),
    )
    key_cooldown_seconds: float = settings_field(
        0.0,
        "Minimum gap before the same API key is reused.",
        "LLM",
        unit="s",
        ge=0.0,
        effect=(
            "After a key is used it waits this long before it is used again, which spreads "
            "requests across keys."
        ),
    )


class PromptsConfig(ConfigSection):
    """Wording of the scoring prompt (prompts.py). The output format
    and JSON constraints are fixed because the response parser depends on
    them."""

    scoring_system: str = settings_field(
        SCORING_SYSTEM_PROMPT,
        "System prompt of the link-scoring LLM call.",
        "Prompts",
        "textarea",
        min_length=1,
        effect=(
            "Changes the instructions the LLM follows on every scoring call; the output format "
            "stays fixed so replies still parse."
        ),
    )
    scoring_rules: str = settings_field(
        SCORING_RULES,
        "RULES block of the scoring prompt.",
        "Prompts",
        "textarea",
        min_length=1,
        effect="Changes the rules the LLM applies when it judges links, on every call.",
    )
    strategy_contexts: dict[str, str] = settings_field(
        {k: v["context"] for k, v in STRATEGIES.items()},
        "Wording that biases the scoring LLM, per scoring strategy.",
        "Prompts",
        "stringmap",
        effect=(
            "Each line tilts the LLM toward that strategy's goal, so changing it shifts which "
            "links score high."
        ),
    )

    @model_validator(mode="after")
    def _known_strategies(self) -> "PromptsConfig":
        unknown = set(self.strategy_contexts) - set(STRATEGIES)
        if unknown:
            raise ValueError(f"Unknown scoring strategy: {', '.join(sorted(unknown))}.")
        return self


def _known_provider(name: str) -> str:
    if name not in LLM_DEFAULT_ENDPOINTS:
        raise ValueError(f"Unknown LLM provider: {name}.")
    return name


def _usable_endpoint(url: str) -> str:
    # Checked per entry, so a refusal is reported at providers.endpoints.<name>.
    if not url.startswith(("http://", "https://")):
        raise ValueError("The endpoint must start with http:// or https://.")
    if url_carries_credentials(url):
        raise ValueError(
            "The endpoint must not contain a user name, password or key. "
            "Remove it from the URL and add the key to the keys store instead."
        )
    return url


ProviderName = Annotated[str, AfterValidator(_known_provider)]
EndpointUrl = Annotated[str, AfterValidator(_usable_endpoint)]


class ProvidersConfig(ConfigSection):
    """Request URL per LLM provider (endpoints.py). Point a
    provider at any compatible server; Gemini takes a base URL."""

    # A refused URL must not be echoed back in the error text.
    model_config = ConfigDict(hide_input_in_errors=True)

    endpoints: dict[ProviderName, EndpointUrl] = settings_field(
        dict(LLM_DEFAULT_ENDPOINTS),
        "Request URL used for each provider.",
        "Providers",
        "stringmap",
        effect=(
            "Changing a URL sends that provider's requests to another server, such as a local or "
            "compatible one."
        ),
    )
