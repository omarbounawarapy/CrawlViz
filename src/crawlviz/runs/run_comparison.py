"""What two recorded runs were started with, where they differ, and which pages each reached."""

from collections.abc import Iterator
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from crawlviz.contracts import RUN_MODE_KEY
from crawlviz.llm import LLM_CALLS_FILE_NAME
from crawlviz.runs.event_log import read_messages
from crawlviz.runs.event_recorder import EVENTS_FILE_NAME
from crawlviz.runs.run_summary import RunSummary
from crawlviz.runs.score_explanation import recorded_calls

InputArea = Literal["run", "blueprint", "settings"]

# What the manifest says beside the blueprint and the settings. The models are left out, as
# the blueprint and the settings name them.
_RUN_INPUTS = (RUN_MODE_KEY, "seed", "git_sha", "stop_conditions")


class InputDifference(BaseModel):
    """One value the two runs were started with that is not the same."""

    model_config = ConfigDict(extra="forbid")

    area: InputArea
    # Where the value is, such as ``fetch.min_delay``.
    path: str
    # Any: a JSON value; null when the run did not have it.
    first: Any
    second: Any


class ReachedPage(BaseModel):
    """A page that one of the runs fetched and the other did not. Scores are raw."""

    model_config = ConfigDict(extra="forbid")

    url: str
    depth: int
    priority: float | None = None
    llm_score: float | None = None


class PromptOverlap(BaseModel):
    """How many different prompts the runs sent to the LLM, and how many both sent."""

    model_config = ConfigDict(extra="forbid")

    first: int
    second: int
    both: int


class RunComparison(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first: RunSummary
    second: RunSummary
    # False when a run has no manifest, so its inputs are not known.
    inputs_known: bool
    differences: list[InputDifference]
    # Null when neither run recorded a call to the LLM.
    prompts: PromptOverlap | None
    fetched_by_both: int
    # Best first.
    only_first: list[ReachedPage]
    only_second: list[ReachedPage]


class ComparedRun(BaseModel):
    """One side of a comparison: the run's folder, summary and manifest."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    run_dir: Path
    summary: RunSummary
    # Any: the stored manifest, see `read_manifest`.
    manifest: dict[str, Any] | None


def compare_runs(first: ComparedRun, second: ComparedRun) -> RunComparison:
    """Compare what two runs were started with and what they reached. A page is the same page
    in both runs when its address is."""
    reached = [_reached_pages(run.run_dir / EVENTS_FILE_NAME) for run in (first, second)]
    manifests = (first.manifest, second.manifest)
    return RunComparison(
        first=first.summary,
        second=second.summary,
        inputs_known=None not in manifests,
        differences=[] if None in manifests else list(_differences(*map(_inputs, manifests))),
        prompts=_prompt_overlap(first.run_dir, second.run_dir),
        fetched_by_both=len(reached[0].keys() & reached[1].keys()),
        only_first=_only_in(*reached),
        only_second=_only_in(*reversed(reached)),
    )


def _inputs(manifest: dict[str, Any] | None) -> dict[tuple[InputArea, str], Any]:
    manifest = manifest or {}
    blueprint = dict(manifest.get("blueprint") or {})
    if manifest.get("stop_conditions"):
        # The manifest's own limits have the defaults filled in; the blueprint's may not.
        blueprint.pop("stop_conditions", None)
    areas: dict[InputArea, dict[str, Any]] = {
        "run": {key: manifest.get(key) for key in _RUN_INPUTS},
        "blueprint": blueprint,
        "settings": manifest.get("runtime_config") or {},
    }
    return {
        (area, path): value for area, values in areas.items() for path, value in _leaves(values)
    }


def _leaves(values: dict[str, Any], prefix: str = "") -> Iterator[tuple[str, Any]]:
    for key, value in values.items():
        if isinstance(value, dict):
            yield from _leaves(value, f"{prefix}{key}.")
        else:
            yield f"{prefix}{key}", value


def _differences(
    first: dict[tuple[InputArea, str], Any], second: dict[tuple[InputArea, str], Any]
) -> Iterator[InputDifference]:
    for area, path in dict.fromkeys([*first, *second]):
        values = first.get((area, path)), second.get((area, path))
        if values[0] != values[1]:
            yield InputDifference(area=area, path=path, first=values[0], second=values[1])


def _prompt_overlap(first: Path, second: Path) -> PromptOverlap | None:
    sent = [
        {call.prompt_hash for call in recorded_calls(run_dir / LLM_CALLS_FILE_NAME)} - {None}
        for run_dir in (first, second)
    ]
    if not any(sent):
        return None
    return PromptOverlap(first=len(sent[0]), second=len(sent[1]), both=len(sent[0] & sent[1]))


def _reached_pages(events_path: Path) -> dict[str, ReachedPage]:
    """The pages the run fetched, by address."""
    pages: dict[str, ReachedPage] = {}  # by page id
    fetched: list[ReachedPage] = []
    for message in read_messages(events_path, ("NODE_ADDED", "NODE_STATE_CHANGED")):
        if message["type"] == "NODE_ADDED":
            node = message["node"]
            pages[node["node_id"]] = ReachedPage(
                url=node["url"],
                depth=node["depth"],
                priority=node.get("priority"),
                llm_score=node.get("llm_score"),
            )
        elif message["state"] == "FETCHED" and message["node_id"] in pages:
            fetched.append(pages[message["node_id"]])
    return {page.url: page for page in fetched}


def _only_in(run: dict[str, ReachedPage], other: dict[str, ReachedPage]) -> list[ReachedPage]:
    pages = [page for url, page in run.items() if url not in other]
    return sorted(pages, key=lambda page: (-(page.priority or 0), page.url))
