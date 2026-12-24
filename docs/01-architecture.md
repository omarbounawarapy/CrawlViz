# Architecture

## System overview

CrawlViz is a single Python process (FastAPI + `asyncio`) that, per crawl, spins up around a dozen independently scheduled pipeline objects wired together through one in-process publish/subscribe event bus. A separate React application connects over WebSocket to watch the resulting event stream, and can scrub backward through it via a replay-with-checkpoints reducer.

Every pipeline, including the UI bridge, is an equal subscriber on the same broker. None of them call each other directly. The only shared contract is the typed event each one publishes or subscribes to.

```mermaid
flowchart TB
    subgraph Control["Control plane (always available)"]
        API["FastAPI app (crawlviz.app)"]
        TemplatesR["api/templates.py<br/>CRUD over JSON blueprints"]
        RunR["api/run.py<br/>start / stop / status"]
        ValidationR["api/validation.py<br/>read-only items.db sampling"]
        ConfigR["api/config.py<br/>runtime config schema (read-only)"]
        API --> TemplatesR & RunR & ValidationR & ConfigR
    end

    subgraph DataPlane["Data plane (one instance per running crawl)"]
        Boot["BootStrapper<br/>parses blueprint, seeds storage"]
        Broker["EventBroker<br/>in-process pub/sub bus"]
        Boot --> Broker

        subgraph Pipelines["13 stage and sink classes (11 subclass BasePipeline), each with its own queue and workers"]
            Req["FetchStage<br/>HTTP fetch"]
            Proc["ExtractStage<br/>link + item extraction"]
            Filt["FilterStage<br/>dedup"]
            Trans["TransformStage<br/>field shaping"]
            Score["ScoreStage<br/>NLP → LLM cascade"]
            Prio["PrioritizeStage<br/>final priority function"]
            Store["StorageSink<br/>writes the in-memory Storage"]
            Export["ExportSink<br/>SQLite batch writer"]
            Retry["RetryStage<br/>backoff on transient failures"]
            Stop["StopController<br/>evaluates stop conditions"]
            Canon["CanonicalizeStage<br/>URL/domain normalization"]
            Log["CrawlLogSink<br/>node lifecycle log"]
            Debug["DebugLogSink<br/>fine-grained trace (optional)"]
        end

        Broker <--> Req & Proc & Filt & Trans & Score & Prio & Store & Export & Retry & Stop & Canon & Log & Debug

        Storage[("In-memory Storage<br/>single source of truth<br/>nodes, links, domains, items")]
        Store --> Storage

        ItemsDB[("items.db (SQLite, WAL)<br/>export-only")]
        Export --> ItemsDB

        NLPSvc["NLPService<br/>embeddings + vector space"]
        LLMSvc["LlmHandler<br/>7 providers, key rotation, retries"]
        Score --> NLPSvc
        Score --> LLMSvc

        Telemetry["TelemetryBridge<br/>event → typed UI message"]
        Snapshot[("CrawlStateSnapshot<br/>server-side UI state mirror")]
        Broker --> Telemetry --> Snapshot
        Gateway["UIWebSocketGateway<br/>:8765, one per crawl"]
        Telemetry --> Gateway
    end

    UI["React frontend (crawler-ui/)<br/>graph, inspector, timeline, metrics"]
    API -. REST :8000 .-> UI
    Gateway -. WebSocket :8765 .-> UI

    RunR -->|starts/stops| Boot
```

**Reading this diagram:** the control plane exists independently of any running crawl. You can list templates or check `/status` with nothing running. The data plane is created fresh for each crawl by `crawlviz.crawl.Crawler` (built in `src/crawlviz/crawl/crawler.py`, bootstrapped by `src/crawlviz/crawl/boot_strapper.py`). Every pipeline talks to the broker and nothing else. During a crawl there are no direct pipeline-to-pipeline method calls. In this codebase, "event-driven" describes the wiring literally. The report's system-overview diagram walks through the same broker, plane split, and storage/export separation at the design level: [Chapter 3: Design, "Global View"](../report/rapport-english.pdf#page=29).

## Component responsibilities

| Component | Owns | Does not do |
|---|---|---|
| `EventBroker` (`src/crawlviz/crawl/event_broker.py`) | Routing typed events to subscribed pipelines | Any domain logic. It doesn't know what a `NodeAddedEvent` *means*. |
| `EventRegistry` (`src/crawlviz/crawl/event_registry.py`) | The subscription table (event type → list of handlers) | Dispatch. That's the broker's job. |
| `BasePipeline` (`src/crawlviz/events/base_pipeline.py`) | Generic worker-pool-over-a-queue lifecycle every pipeline inherits | Business logic. Subclasses override `_process()`. |
| `Storage` (`src/crawlviz/storage/storage.py`) | The single in-memory source of truth for nodes, links, domains, and extracted items during a crawl | Persistence. It's gone when the process exits. |
| `ExportSink` | The *only* writer to `items.db` | Anything about the live crawl graph. Export is a one-way, append-only sink. |
| `NLPService` (`src/crawlviz/nlp/nlp_service.py`) | A stable interface (`score_links`, `update_space`) over the embedding engine and vector space; link features live in `src/crawlviz/nlp/link_features.py` and the first space is built by `src/crawlviz/nlp/space_bootstrap.py` | Vector-space mutation. That's `SpaceUpdater`'s job, invoked only through `NLPService`. |
| `LlmHandler` (`src/crawlviz/llm/llm_handler.py`) | Provider-agnostic orchestration of one LLM request: key selection, translation, retries | Prompt construction or result interpretation. Those live in `src/crawlviz/llm/prompts.py` and `src/crawlviz/scoring/results_mapper.py`. |
| `TelemetryBridge` (`src/crawlviz/telemetry/telemetry_bridge.py`) | Translating domain events into the small set of typed UI messages defined in `docs/crawl_messages.ts` | Any transport. It hands finished messages to the gateway and nothing else. |
| `UIWebSocketGateway` (`src/crawlviz/telemetry/ui_websocket_gateway.py`) | Accepting connections, sending catch-up snapshots, broadcasting | Any interpretation of what it's broadcasting. By its own docstring: "no business logic of any kind." |

## The control-plane / data-plane split

The API's routers (`templates`, `run`, `validation`, `config` and the rest, mounted in `src/crawlviz/app/main.py`) are always live, independent of whether a crawl is executing. The split is close to CQRS: commands (`POST /run`, `POST /stop`) go through `src/crawlviz/api/run.py` and mutate the running `Crawler` instance; queries about a *finished* crawl's data go through `src/crawlviz/api/validation.py` and read `items.db` directly, never touching the live in-memory `Storage`. The live in-memory graph, meanwhile, is exposed only through the WebSocket data plane (`UIWebSocketGateway`), not through REST. A REST client cannot ask "what does the graph look like right now"; only a WebSocket client, subscribed to the live event stream, can. The report describes the same control-plane and data-plane split: [Chapter 3: Design, "Global View"](../report/rapport-english.pdf#page=29).

This separation lets `src/crawlviz/api/validation.py` stay a small, read-only, allowlisted SQL layer (`src/crawlviz/api/validation_db.py`). Table names are checked against a regex and a blocklist of SQLite internals before ever being interpolated into a query string, every query is `LIMIT`-bounded (max 50 rows), and the connection is opened `mode=ro`. It has no reason to be more than that, because it was never asked to also serve live state.

## Storage: two different things named similarly

The report and the code both separate two persistence concepts that are easy to confuse ([Chapter 3: Design, "Global View"](../report/rapport-english.pdf#page=29), on the in-memory storage object versus the export database):

1. **The in-memory `Storage` object** (`src/crawlviz/storage/storage.py`): a set of dicts holding `Node`, `Link`, `Domain`, and extracted-item objects, keyed by ID, with content-hash-based dedup sets for both links and items. This is mutated exclusively by `StorageSink` and is the graph the UI is watching live. It does not survive process exit.
2. **`items.db`**: a SQLite database, one table per `(domain, blueprint_id)` pair, written exclusively by `ExportSink` in response to `TransformationCompletedEvent`. This is what `src/crawlviz/api/validation.py` reads, and what actually survives a crawl.

A node's *links* live only in-memory (they're needed for graph traversal, not for the export sink); a node's *extracted items* are the only thing that reaches `items.db`. The two pipelines that write each (`StorageSink` and `ExportSink`) both subscribe to `TransformationCompletedEvent`. They're two independent consumers of the same signal, not a producer/consumer chain between them.

## Semantic and LLM services, encapsulated

The scoring pipeline never touches an embedding model, a vector index, or an HTTP client directly. It goes through `NLPService` and `LlmHandler`, both of which fully own their internal complexity:

- `NLPService` wraps `EmbeddingEngine` (a `sentence-transformers` model wrapper; `encode()` is not cached), `FeatureExtractor` (turns a `Link` into ~7 named scalar signals), and `VectorSpace` (the semantic basis vectors + `numpy`-backed cosine similarity, with a `DBSCAN`-based coverage/novelty measure; see [`04-deep-dive-semantic-scoring.md`](04-deep-dive-semantic-scoring.md)).
- `LlmHandler` wraps `KeyManager` (cooldown-based multi-key rotation), a per-provider `Translator` (`OpenRouterTranslator`, `OpenAITranslator`, `AnthropicTranslator`, `GeminiTranslator`, `NvidiaTranslator`, `GroqTranslator`, or `HuggingFaceTranslator`, selected by the blueprint's `scoring_type`/`llm_type` string), and `NetworkClient` (the actual `aiohttp` request/retry loop).

Both are constructed once by `BootStrapper` and handed to the pipelines that need them. This is plain dependency injection, not a framework. It makes it possible to unit-test, say, `PrioritizeStage`'s strategy functions (see `tests/priority/test_priority_strategy.py`) without spinning up a real embedding model or a network client.

## Extensibility

Because every pipeline's only coupling to the rest of the system is "subscribe to these event types, emit those event types," adding a new pipeline means one entry in `STAGES` (`src/crawlviz/crawl/stages.py`) and a handler for each event it receives; the crawler subscribes it to those events. No existing pipeline changes. `TelemetryBridge` is an example: it was added as one more subscriber, and the crawl pipelines that already existed needed no changes.

## Where to go next

- For a concrete trace of one link's journey through every pipeline above: [`02-execution-walkthrough.md`](02-execution-walkthrough.md).
- For why the event bus exists and how the `Node.ready` synchronization gate resolves a real race condition: [`03-deep-dive-event-pipeline.md`](03-deep-dive-event-pipeline.md).
- For how NLP and LLM scoring actually combine into a priority number: [`04-deep-dive-semantic-scoring.md`](04-deep-dive-semantic-scoring.md).
