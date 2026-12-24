"""``GET /api/v2/blueprints``: the blueprint files by name and topic."""

import logging
from pathlib import Path

from fastapi import APIRouter

from crawlviz.api.api_versions import API_V2_PREFIX
from crawlviz.api.schemas import BlueprintList, BlueprintSummary
from crawlviz.config import TEMPLATES_DIR
from crawlviz.config.blueprint_file import load_blueprint_file
from crawlviz.config.template_names import TEMPLATE_SUFFIX
from crawlviz.contracts import SchemaVersionError, StoredFormatError

logger = logging.getLogger(__name__)

router = APIRouter(prefix=API_V2_PREFIX, tags=["blueprints"])


def _topic(path: Path) -> str | None:
    """What the blueprint looks for; None when it does not say or cannot be read. A file
    that cannot be read is still listed: choosing it says what is wrong with it."""
    try:
        blueprint = load_blueprint_file(path)
    except (OSError, ValueError, SchemaVersionError, StoredFormatError) as exc:
        logger.warning("The blueprint %s could not be read for the list: %s", path.name, exc)
        return None
    topic = blueprint.get("target_topic") if isinstance(blueprint, dict) else None
    return topic.strip() or None if isinstance(topic, str) else None


@router.get("/blueprints", response_model=BlueprintList, operation_id="fetchBlueprints")
def fetch_blueprints() -> BlueprintList:
    files = sorted(Path(TEMPLATES_DIR).glob(f"*{TEMPLATE_SUFFIX}"))
    return BlueprintList(
        blueprints=[
            BlueprintSummary(file=path.name, name=path.stem, topic=_topic(path)) for path in files
        ]
    )
