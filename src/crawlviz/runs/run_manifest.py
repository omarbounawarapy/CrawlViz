"""The run manifest: what a crawl was started with, written beside its event log."""

from dataclasses import dataclass
from typing import Any, Protocol

from crawlviz.contracts import RERUN_OF_KEY, RUN_MODE_KEY, dump_run_manifest
from crawlviz.runs.event_recorder import EventRecorder
from crawlviz.runs.manifest_redaction import redact_manifest


class EmbeddingSettings(Protocol):
    @property
    def model_name(self) -> str: ...


class ManifestConfig(Protocol):
    """What the manifest reads from the runtime configuration (`RuntimeConfig` fits it).

    A protocol, so recorded runs do not import the config layer above them.
    """

    @property
    def embeddings(self) -> EmbeddingSettings: ...

    # Any: the settings as JSON-shaped data.
    def model_dump(self, *, mode: str) -> dict[str, Any]: ...


@dataclass(frozen=True)
class RunManifestWriter:
    """Collects the inputs of one crawl and writes them, with secrets removed, as its manifest."""

    crawl_id: str
    # The blueprint is JSON loaded from a template file.
    blueprint: dict[str, Any]
    config: ManifestConfig
    model_information: Any
    # The code revision the crawl ran, or None outside a git checkout.
    git_sha: str | None
    seed: int | None
    fetch_concurrency: int
    scoring_concurrency: int
    # What the crawl stops on, defaults and the priority strategy filled in, so a reader
    # does not have to know the defaults of the code revision that ran it.
    stop_conditions: dict[str, Any]
    # "offline" or "live"; None when the caller of the crawl did not say.
    run_mode: str | None = None
    # The run this one repeats, or None.
    rerun_of: str | None = None

    def build(self) -> dict[str, Any]:
        return {
            "crawl_id": self.crawl_id,
            "blueprint": self.blueprint,
            "runtime_config": self.config.model_dump(mode="json"),
            "embedding_model": self.config.embeddings.model_name,
            "llm_model": self.model_information,
            "git_sha": self.git_sha,
            "seed": self.seed,
            "fetch_concurrency": self.fetch_concurrency,
            "scoring_concurrency": self.scoring_concurrency,
            "stop_conditions": self.stop_conditions,
            RUN_MODE_KEY: self.run_mode,
            RERUN_OF_KEY: self.rerun_of,
        }

    def write(self, recorder: EventRecorder) -> None:
        recorder.write_manifest(dump_run_manifest(redact_manifest(self.build())))
