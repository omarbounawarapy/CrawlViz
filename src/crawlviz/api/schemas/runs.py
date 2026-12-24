"""Replies of ``/api/v2/runs`` that are not a model of `crawlviz.runs`."""

from pydantic import BaseModel, ConfigDict


class DeleteRunReply(BaseModel):
    """The run is in the trash; `restorable_until` is in Unix seconds."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    restorable_until: float
