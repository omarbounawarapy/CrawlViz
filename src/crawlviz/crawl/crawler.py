"""Composition root for a single crawl session.

``Crawler.start()`` reads a blueprint (see ``crawlviz.crawl.boot_strapper``),
builds the 13 pipelines from the registry in ``crawlviz.crawl.stages`` (plus the
space updater and the telemetry bridge and gateway) described in the
project report's architecture chapters, wires them together through one
:class:`~crawlviz.crawl.event_broker.EventBroker`, and runs them concurrently
until a stop condition fires and every pipeline has drained (see
``crawlviz.crawl.stop_controller``), or until the task is cancelled from
outside (the manual STOP endpoint in ``crawlviz.api.run``).
"""

import asyncio
import logging
import secrets
from collections.abc import Awaitable, Sequence
from contextlib import AsyncExitStack
from datetime import datetime
from pathlib import Path
from typing import Any

from crawlviz.config import BASE_DIR, RuntimePaths, default_runtime_paths
from crawlviz.config.runtime_config import RuntimeConfig, default_runtime_config
from crawlviz.config.template_names import template_stem
from crawlviz.contracts import SettingChange
from crawlviz.crawl.boot_strapper import BootStrapper
from crawlviz.crawl.event_broker import EventBroker
from crawlviz.crawl.live_settings import LiveSettingsApplier, live_values, setting_changes
from crawlviz.crawl.llm_clients import build_call_log, build_traced_llm
from crawlviz.crawl.run_mode import RunMode
from crawlviz.crawl.stages import (
    STAGES,
    StageInputs,
    build_page_fetcher,
    build_stages,
    priority_strategy_name,
    resolved_stop_conditions,
)
from crawlviz.crawl.ui_layer import RunRecord, build_ui_layer
from crawlviz.events import Fetcher, LlmSender, StatusReporter
from crawlviz.llm import (
    AnswerReplay,
    CallBudget,
    KeyManager,
    ReplayedLlm,
    TracedLlmHandler,
    load_crawl_prices,
)
from crawlviz.nlp import BufferManager, NLPService, SpaceUpdater
from crawlviz.runs import RecordingGateway, RunManifestWriter
from crawlviz.scoring import ScoringService

# Traceability is a second, finer-grained event stream (crawlviz.shared.trace_emitter)
# plus thin wrappers around the network and LLM clients that emit it; it produces the
# "[NLP] SCORE_EMITTED" / "[LLM] DISPATCHED" debug log lines.
from crawlviz.shared import (
    TracedNetworkClient,
    TraceEmitter,
    configure_url_normalization,
    get_git_revision,
    log_context,
)
from crawlviz.storage import Storage
from crawlviz.telemetry import StatusBoard

logger = logging.getLogger(__name__)

# Drawn random seeds are below this, short enough to read and copy.
SEED_LIMIT = 2**31

# Crawl ids name directories under logs, debug and export, so they use only
# letters, digits, hyphens and underscores (no colons).
CRAWL_ID_TIME_FORMAT = "%Y-%m-%d_%H-%M-%S"


def template_file_of(crawl_id: str) -> str:
    """The template a crawl was started from, read from the id `new_crawl_id` gave it."""
    time_length = len(datetime.now().strftime(CRAWL_ID_TIME_FORMAT))
    return f"{crawl_id[: -time_length - 1]}.json"


def new_crawl_id(template_file: str) -> str:
    """The id of a crawl of this template started now: the template's stem and the time."""
    return f"{template_stem(template_file)}-{datetime.now().strftime(CRAWL_ID_TIME_FORMAT)}"


class Crawler:
    """Builds and runs one crawl session end to end.

    A Crawler is single-use: construct it with a blueprint filename,
    then ``await crawler.start()``.
    """

    def __init__(
        self,
        template_file: str,
        config: RuntimeConfig | None = None,
        paths: RuntimePaths | None = None,
        key_manager: KeyManager | None = None,
        seed: int | None = None,
        fetch_concurrency: int | None = None,
        scoring_concurrency: int | None = None,
        ui_port: int | None = None,
        llm: LlmSender | None = None,
        fetcher: Fetcher | None = None,
        status_reporter: StatusReporter | None = None,
        crawl_id: str | None = None,
        run_mode: RunMode | None = None,
        blueprint: dict[str, Any] | None = None,
        rerun_of: str | None = None,
        answer_replay: AnswerReplay | None = None,
    ):
        self.config = config if config is not None else default_runtime_config()
        configure_url_normalization(
            self.config.url.strip_fragment, self.config.url.strip_trailing_slash
        )
        # Explicit arguments win over the config, which wins over defaults.
        self.ui_port = ui_port if ui_port is not None else self.config.observability.ui_port
        chosen_seed = seed if seed is not None else self.config.run.seed
        # Drawn when none was chosen, so the manifest holds what it takes to repeat the run.
        self.seed = chosen_seed if chosen_seed is not None else secrets.randbelow(SEED_LIMIT)
        self.fetch_concurrency = (
            fetch_concurrency
            if fetch_concurrency is not None
            else self.config.pipelines.fetch.workers
        )
        self.scoring_concurrency = (
            scoring_concurrency
            if scoring_concurrency is not None
            else self.config.pipelines.score.workers
        )
        self.paths = paths if paths is not None else default_runtime_paths()
        self.storage = Storage()
        self.template_file = template_file
        self.event_broker = EventBroker()
        # Built lazily in _setup_traceability so constructing a Crawler
        # does not need keys.json.
        self.key_manager = key_manager
        # One budget per crawl: every scoring worker draws from the same counter.
        self.call_budget = CallBudget.from_settings(self.config.llm)
        # Replace the LLM provider and the HTTP client, for offline runs
        # (see the offline package). Without them the crawl needs keys and network.
        self.llm = llm
        self.fetcher = fetcher
        # What each subsystem reports to. By default a board that the UI watches and GET
        # /status reads; the null reporter (benchmark, pins) records nothing and has no board.
        self.status_board: StatusBoard | None = None
        if status_reporter is None:
            status_reporter = StatusBoard()
        if isinstance(status_reporter, StatusBoard):
            self.status_board = status_reporter
        self.status_reporter: StatusReporter = status_reporter
        # Recorded in the manifest, so a demo run is never taken for a real one.
        self.run_mode = run_mode
        # A repeated run brings the blueprint it was recorded with, and names that run.
        self._given_blueprint = blueprint
        self.rerun_of = rerun_of
        # The LLM answers of that run, when this one replays them.
        self.answer_replay = answer_replay
        # The run API picks the id when the crawl is asked for, so it can answer with it.
        self.crawl_id = crawl_id if crawl_id is not None else new_crawl_id(template_file)

    async def start(self) -> None:
        # Every log line of the crawl, and of the stage tasks it creates, carries this id.
        with log_context(crawl_id=self.crawl_id):
            blueprint = await BootStrapper(
                self.event_broker,
                self.storage,
                self.template_file,
                templates_dir=self.paths.templates_dir,
                blueprint=self._given_blueprint,
            ).bootstrap()
            await self._run_session(blueprint)

    async def _run_session(self, blueprint: dict[str, Any]) -> None:
        """Build the stages for `blueprint` and run them until the crawl ends.

        Whatever ends it -- a stop condition, a failure, a cancelled task --
        every resource built on the way is released, in reverse order: the HTTP
        sessions, the UI gateway (its port) and event log, and the vectors still
        buffered for the semantic space. A step that fails does not skip the
        steps after it."""
        async with AsyncExitStack() as cleanup:
            self._load_blueprint_config(blueprint)
            # First, so the UI follows the slow steps below: the model and the semantic space.
            ui_gateway = self._build_ui_layer()
            live_feed = asyncio.ensure_future(ui_gateway.start())
            cleanup.push_async_callback(self._close_live_feed, live_feed)
            self._watch_status()

            tracer, traced_network, traced_llm = self._setup_traceability()
            if traced_network is not None:
                cleanup.push_async_callback(traced_network.close)

            # Built here, so it is closed even when a later stage fails to build.
            fetcher = (
                self.fetcher if self.fetcher is not None else build_page_fetcher(self.config.fetch)
            )
            cleanup.push_async_callback(fetcher.close)

            nlp_service, space_updater, scoring_service = await self._build_nlp_subsystem(
                traced_llm, tracer
            )
            cleanup.push_async_callback(space_updater.force_flush)

            pipelines = self._build_pipelines(blueprint, nlp_service, scoring_service, fetcher)
            self._wire_subscriptions(pipelines, space_updater)

            await self._run_until_stopped(
                [self.event_broker.start(), live_feed],
                self._collect_stage_tasks(pipelines, space_updater),
                grace=self.config.run.shutdown_grace,
            )

    async def _close_live_feed(self, live_feed: asyncio.Future[None]) -> None:
        """Send the last status, free the port and wait for the feed to end. Its own error
        was raised by `_run_until_stopped`, or gives way to the one that ended the crawl."""
        await self._telemetry.close()
        await asyncio.gather(live_feed, return_exceptions=True)

    async def request_stop(self) -> bool:
        """Ask a running crawl to stop the way a stop condition does, so every
        stage drains and flushes. False when the stages are not built yet."""
        stopping = getattr(self, "_pipelines", {}).get("stopping")
        if stopping is None:
            return False
        await stopping.stop_on_request()
        return True

    def queue_depths(self) -> dict[str, Any]:
        """Items waiting in each stage's queue right now, keyed by the Pipelines setting name."""
        pipelines = getattr(self, "_pipelines", None) or {}
        out = {}
        for spec in STAGES:
            queue = getattr(pipelines.get(spec.key), "queue", None)
            if spec.setting is None or queue is None:
                continue
            out[spec.setting] = {"size": queue.qsize(), "max": queue.maxsize or None}
        return out

    def page_counts(self) -> dict[str, int] | None:
        """Pages found and pages fetched so far; None before the UI layer is built."""
        telemetry = getattr(self, "_telemetry", None)
        if telemetry is None:
            return None
        metrics = telemetry.snapshot.metrics
        return {"found": metrics.nodes_created, "fetched": metrics.nodes_fetched}

    def apply_live(self, patch: dict[str, Any]) -> RuntimeConfig:
        """Change live-flagged settings of the running crawl (see
        src/crawlviz/crawl/live_settings.py)."""
        applier = LiveSettingsApplier(getattr(self, "_pipelines", {}))
        self.config = applier.apply(self.config, patch)
        return self.config

    def live_settings(self) -> dict[str, Any]:
        """The settings `change_settings` takes now, with the values this crawl has."""
        return live_values(self.config, getattr(self, "_pipelines", {}))

    async def change_settings(self, patch: dict[str, Any]) -> list[SettingChange]:
        """`apply_live`, then tell the UI and the recording what changed.

        Raises:
            LiveSettingsError, ValidationError: As `apply_live`; nothing is changed.
        """
        before = self.config
        changes = setting_changes(before, self.apply_live(patch))
        telemetry = getattr(self, "_telemetry", None)
        if changes and telemetry is not None:
            await telemetry.send_settings_changed(changes)
        return changes

    async def _run_until_stopped(
        self,
        closers: list[Awaitable[None]],
        stages: list[Awaitable[None]],
        grace: float = 5.0,
    ) -> None:
        """Run the closers and the stages. The crawl ends when a closer does (the event
        broker, on StopCrawlEvent, and the UI gateway, which the telemetry bridge stops on
        the same event). The stages then get `grace` seconds before any straggler is
        cancelled, so one hung task cannot keep the crawl "running".

        A stage that returns early, such as a sink that is switched off, does not end the
        crawl. A task that raises ends it at once: the others are cancelled and the error
        propagates."""
        closing = [asyncio.ensure_future(closer) for closer in closers]
        running = [*closing, *(asyncio.ensure_future(stage) for stage in stages)]
        try:
            if await self._wait_for_end(closing, running):
                others = [task for task in running if not task.done()]
                if others:
                    await asyncio.wait(others, timeout=grace)
            for task in running:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*running, return_exceptions=True)
            for task in running:
                error = None if task.cancelled() else task.exception()
                if error is not None:
                    raise error
        finally:
            # Await the cancelled tasks: their own `finally` blocks (the export
            # flush, closing the log files) only run once they get the cancel.
            for task in running:
                task.cancel()
            await asyncio.gather(*running, return_exceptions=True)

    @staticmethod
    async def _wait_for_end(
        closing: Sequence[asyncio.Future[None]], running: Sequence[asyncio.Future[None]]
    ) -> bool:
        """Wait until a closer has finished (True) or any task has raised (False)."""
        pending = set(running)
        while pending:
            done, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
            if any(not task.cancelled() and task.exception() for task in done):
                return False
            if any(task in closing for task in done):
                return True
        return True

    # =========================================================
    # COMPOSITION STEPS
    # =========================================================
    # The stages themselves come from the registry in src/crawlviz/crawl/stages.py.

    def _load_blueprint_config(self, blueprint: dict[str, Any]) -> None:
        """Unpack the parts of the blueprint the crawler itself reads; the
        stages read theirs from `StageInputs` (src/crawlviz/crawl/stages.py).
        """
        self.blueprint = blueprint
        self.blueprint_id = blueprint["blueprint_id"]

        self.scoring_config = blueprint["scoring"]
        self.scoring_strategy = self.scoring_config.get("strategy")
        self.scoring_params = self.scoring_config.get("params")
        self.scoring_type = self.scoring_params.get("scoring_type")
        self.model_information = self.scoring_params.get("model_information")

        self.target_topic = blueprint["target_topic"]
        self.expansion_config = blueprint["expansion"]

    def _setup_traceability(
        self,
    ) -> tuple[TraceEmitter, TracedNetworkClient | None, TracedLlmHandler]:
        """The tracer (TRACE_MODE / TRACE_SAMPLE_RATE from the environment) and the traced
        LLM stack (`build_traced_llm`); an injected LLM sender needs no HTTP client."""
        tracer = TraceEmitter.from_env(self.event_broker)
        if self.llm is not None:
            # No keys and no LLM HTTP traffic: the injected sender answers.
            return tracer, None, TracedLlmHandler(self.llm, tracer)
        prices = load_crawl_prices(self.paths.llm_prices_file)
        call_log = build_call_log(self._run_dir, self.call_budget, self.status_reporter, prices)
        replay = self.answer_replay
        if replay is not None and not replay.ask_model_when_missing:
            return tracer, None, TracedLlmHandler(ReplayedLlm(replay.answers, call_log), tracer)
        if self.key_manager is None:
            # Created when missing: a local model needs no key, so nobody may have made it.
            self.key_manager = KeyManager.load_or_create(
                cooldown=self.config.llm.key_cooldown_seconds,
                keys_file=self.paths.keys_file,
            )
        traced_network, traced_llm = build_traced_llm(
            self.config, self.key_manager, tracer, call_log, replay
        )
        return tracer, traced_network, traced_llm

    async def _build_nlp_subsystem(
        self, traced_llm: TracedLlmHandler, tracer: TraceEmitter
    ) -> tuple[NLPService, SpaceUpdater, ScoringService]:
        """Builds the semantic space (NLPService/BufferManager/
        SpaceUpdater) and the LLM scoring service. `_load_blueprint_config`
        must have run first (reads self.target_topic, self.blueprint_id,
        self.expansion_config, self.scoring_*).
        """
        logger.info("Starting NLP service for crawl %s", self.crawl_id)
        buffer_manager = BufferManager(max_size=self.config.embeddings.buffer_max_size)
        nlp_service = NLPService(
            blueprint_id=self.blueprint_id,
            target_topic=self.target_topic,
            llm_handler=traced_llm,
            expansion_config=self.expansion_config,
            embedding_backend=self.config.embeddings.backend,
            model_name=self.config.embeddings.model_name,
            store_base_dir=str(self.paths.space_store_dir),
            persist_space=bool(self.expansion_config.get("persist_space", False)),
            tracer=tracer,
            buffer_manager=buffer_manager,
            composite_weights=dict(self.config.nlp.composite_weights),
            target_top_k=self.config.nlp.target_top_k,
            cluster_eps=self.config.nlp.cluster_eps,
            cluster_min_samples=self.config.nlp.cluster_min_samples,
            status_reporter=self.status_reporter,
        )
        await nlp_service.start()

        space_updater = SpaceUpdater(
            nlp_service=nlp_service,
            buffer_manager=buffer_manager,
            flush_interval=self.config.embeddings.flush_interval_seconds,
            flush_threshold=self.config.embeddings.flush_threshold,
            status=nlp_service.status,
        )

        scoring_service = ScoringService(
            traced_llm,
            self.target_topic,
            self.scoring_strategy,
            self.scoring_type,
            self.model_information,
            system_prompt=self.config.prompts.scoring_system,
            rules=self.config.prompts.scoring_rules,
            strategy_contexts=dict(self.config.prompts.strategy_contexts),
        )

        return nlp_service, space_updater, scoring_service

    def _build_pipelines(
        self,
        blueprint: dict[str, Any],
        nlp_service: NLPService,
        scoring_service: ScoringService,
        fetcher: Fetcher,
    ) -> dict[str, Any]:
        """Build every stage from the registry in src/crawlviz/crawl/stages.py, keyed by
        stage, and keep them for `queue_depths` and `apply_live`."""
        self._pipelines = build_stages(
            StageInputs(
                broker=self.event_broker,
                storage=self.storage,
                config=self.config,
                paths=self.paths,
                crawl_id=self.crawl_id,
                blueprint=blueprint,
                nlp_service=nlp_service,
                scoring_service=scoring_service,
                call_budget=self.call_budget,
                fetch_concurrency=self.fetch_concurrency,
                scoring_concurrency=self.scoring_concurrency,
                seed=self.seed,
                fetcher=fetcher,
                status_reporter=self.status_reporter,
            )
        )
        return self._pipelines

    def _wire_subscriptions(self, p: dict[str, Any], space_updater: SpaceUpdater) -> None:
        """Subscribe every stage, then the space updater, then the UI bridge, to the
        events it names in `event_types` (crawlviz.events.EventConsumer). This
        order is the order consumers receive an event in."""
        for consumer in (*p.values(), space_updater, self._telemetry):
            self.event_broker.subscribe(consumer, consumer.event_types)

    def _build_ui_layer(self) -> RecordingGateway:
        layer = build_ui_layer(
            config=self.config,
            ui_port=self.ui_port,
            priority_strategy=priority_strategy_name(self.blueprint, self.config),
            record=RunRecord(self._run_dir, self._run_manifest()),
        )
        self._telemetry = layer.telemetry
        return layer.gateway

    @property
    def _run_dir(self) -> Path:
        """Where this crawl's event log, manifest and LLM call records are written."""
        return self.paths.export_dir / self.crawl_id

    def _run_manifest(self) -> dict[str, Any]:
        return RunManifestWriter(
            crawl_id=self.crawl_id,
            blueprint=self.blueprint,
            config=self.config,
            model_information=self.model_information,
            git_sha=get_git_revision(BASE_DIR),
            seed=self.seed,
            fetch_concurrency=self.fetch_concurrency,
            scoring_concurrency=self.scoring_concurrency,
            stop_conditions=resolved_stop_conditions(self.blueprint, self.config),
            run_mode=self.run_mode,
            rerun_of=self.rerun_of,
        ).build()

    def _watch_status(self) -> None:
        """Stream the status board to the UI. It needs the running event loop, so it is a
        step of its own after the UI layer is built."""
        if self.status_board is not None:
            self._telemetry.watch_status(self.status_board)

    def _collect_stage_tasks(
        self, p: dict[str, Any], space_updater: SpaceUpdater
    ) -> list[Awaitable[None]]:
        return [
            *(stage.start() for stage in p.values()),
            space_updater.start(),
        ]
