"""Turns a blueprint JSON file into the runtime objects a crawl needs.

See src/crawlviz/config/blueprint_translator.py for how a blueprint gets authored,
and templates/*.json for examples. BootStrapper only *consumes* an
already-assembled blueprint: it registers each domain, creates a
Node per seed URL, and emits the NodeAddedEvent that starts the crawl.
"""

import logging
from pathlib import Path
from typing import Any

from crawlviz.config import TEMPLATES_DIR
from crawlviz.config.blueprint_file import load_blueprint_file
from crawlviz.config.blueprint_schema import validate_blueprint
from crawlviz.config.extraction_profiles import resolve_extraction_profile
from crawlviz.config.template_names import resolve_template_path
from crawlviz.events import NodeAddedEvent
from crawlviz.shared import Domain, EventEmitter, Node
from crawlviz.storage import Storage

logger = logging.getLogger(__name__)

# The stop conditions that have a default in the blueprint schema.
CRAWL_LIMIT_KEYS = ("max_nodes", "max_depth", "max_duration")


class BootStrapper:
    """``blueprint`` is crawled instead of the file's content when a run is repeated: the
    file may have changed since, or be gone."""

    def __init__(
        self,
        event_broker: EventEmitter,
        storage: Storage,
        template_file: str,
        templates_dir: Path = TEMPLATES_DIR,
        blueprint: dict[str, Any] | None = None,  # Any: a blueprint is JSON
    ):
        self.event_broker = event_broker
        self.storage = storage
        self.template_file = resolve_template_path(templates_dir, template_file)
        self.template = blueprint

    async def bootstrap(self) -> dict[str, Any]:
        template = self.load_template()

        self.inject_domains(template.get("domains", {}))
        await self.inject_seeds(template.get("seeds", []))

        logger.info("Bootstrapped crawl from %s", self.template_file.name)
        return template

    def load_template(self) -> dict[str, Any]:
        if self.template is None:
            if not self.template_file.exists():
                raise FileNotFoundError(f"Blueprint template not found: {self.template_file}")
            self.template = load_blueprint_file(self.template_file)

        validated = validate_blueprint(self.template)
        # The crawl reads the raw dict, so a limit the blueprint left out is filled in
        # from the schema's default here.
        for limit in CRAWL_LIMIT_KEYS:
            self.template["stop_conditions"].setdefault(
                limit, getattr(validated.stop_conditions, limit)
            )
        # Profile-mode blueprints carry a profile id, not fields; the crawl reads fields.
        self.template["extraction"] = resolve_extraction_profile(self.template["extraction"])
        return self.template

    def inject_domains(self, domains: dict[str, Any]) -> None:
        for name, params in domains.items():
            domain = Domain(
                name=name,
                # Seed pages name their domain by this URL, not by its key.
                base_url=params.get("base_url"),
                link_selector=params.get("link_selector"),
            )
            self.storage.add_domain(domain)

    async def inject_seeds(self, seeds: list[dict[str, Any]]) -> None:
        for seed in seeds:
            node_id = self.storage.next_id()
            domain = self.storage.get_domain(seed["domain"])

            node = Node(node_id, url=seed["url"], domain=domain)
            self.storage.add_node(node)

            await self.event_broker.emit(NodeAddedEvent(correlation_id=str(node_id), node=node))
