"""Recorded runs: the event recorder, the run manifest and its redaction, the run store.

Other areas import from `crawlviz.runs`, never from a module inside it (ARCH-2).
"""

from .event_recorder import EventRecorder, RecordingGateway
from .manifest_redaction import redact_manifest
from .run_comparison import RunComparison
from .run_manifest import ManifestConfig, RunManifestWriter
from .run_store import (
    RUN_TRASH_TTL_SECONDS,
    PageNotFoundError,
    RunDetail,
    RunInProgressError,
    RunNotFoundError,
    RunPage,
    RunStore,
    RunUnreadableError,
)
from .run_summary import RunProblem, RunSummary
from .score_explanation import ScoreExplanation
from .skipped_links import SkippedLinks

__all__ = [
    "RUN_TRASH_TTL_SECONDS",
    "EventRecorder",
    "ManifestConfig",
    "PageNotFoundError",
    "RecordingGateway",
    "RunComparison",
    "RunDetail",
    "RunInProgressError",
    "RunManifestWriter",
    "RunNotFoundError",
    "RunPage",
    "RunProblem",
    "RunStore",
    "RunSummary",
    "RunUnreadableError",
    "ScoreExplanation",
    "SkippedLinks",
    "redact_manifest",
]
