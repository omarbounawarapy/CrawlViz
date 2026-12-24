"""The reply of ``GET /api/v2/blueprints``."""

from pydantic import BaseModel, ConfigDict


class BlueprintSummary(BaseModel):
    """One blueprint file. ``topic`` is null when the file has none or cannot be read."""

    model_config = ConfigDict(extra="forbid")

    file: str
    name: str
    topic: str | None


class BlueprintList(BaseModel):
    model_config = ConfigDict(extra="forbid")

    blueprints: list[BlueprintSummary]
