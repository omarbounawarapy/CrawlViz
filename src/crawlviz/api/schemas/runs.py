"""Replies of ``/api/v2/runs`` that are not a model of `crawlviz.runs`, and of ``/run`` and
``/stop``."""

from pydantic import BaseModel, ConfigDict


class RunStartedReply(BaseModel):
    """The blueprint file the crawl was started from."""

    model_config = ConfigDict(extra="forbid")

    started: str


class StopReply(BaseModel):
    """`graceful` is there when a crawl was running, `detail` when none was."""

    model_config = ConfigDict(extra="forbid")

    stopped: bool
    graceful: bool | None = None
    detail: str | None = None


class DeleteRunReply(BaseModel):
    """The run is in the trash; `restorable_until` is in Unix seconds."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    restorable_until: float
