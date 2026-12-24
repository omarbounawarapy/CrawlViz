# Deep Dive: Resilience & Observability

## Resilience: surviving a network that doesn't cooperate

A crawler's dominant source of uncertainty is the network: response times ranging from milliseconds to multi-second stalls, servers that don't respond at all, and rate-limit blocks (`429 Too Many Requests`) from sites that don't want to be hit at whatever pace the crawler defaults to. CrawlViz's answer, implemented in `src/crawlviz/fetch/fetch_stage.py` and `src/crawlviz/fetch/retry_stage.py`, has three parts working together rather than one:

**Rate limiting is a hard floor, not a target.** `FetchStage` enforces a fixed minimum delay between requests *per worker* (the report's reference run used 1 req/s across 2 workers). This is enforced before a request is even attempted, not reactively after a `429`.

**Exponential backoff is shared per pipeline, not per request.** `self.backoff_delay` lives on the `FetchStage` instance, not on individual requests. Every worker in that pipeline observes and updates the same backoff state. On a transient failure or a `429`, the delay doubles (capped at a configured maximum); on success, it decays back down gradually rather than resetting instantly, so a pipeline that just recovered from rate-limiting doesn't immediately slam the target again at full speed.

**Jitter desynchronizes concurrent workers.** A small random delay (`random.uniform(0, 0.2)` seconds) is added on top of the computed backoff for each worker independently. Without jitter, workers that back off at the same moment retry in lockstep. This is the thundering-herd pattern that the report's [§2.5: Resilience Strategies](../report/rapport-english.pdf#page=14) names as the reason for jitter.

**A separate `RetryStage` handles content-level failures**, not just network-level ones. It subscribes to `RequestFailedEvent` and `EmptyScoreResultsEvent` (an LLM call that came back with nothing usable) and re-queues the affected node back through `FetchStage`, decoupled from the low-level backoff/jitter logic living in the pipeline itself. This is a second retry mechanism at a different layer. Network resilience and pipeline recovery are handled by different components.

## Deduplication: what "filtered" actually means

`FilterStage` maintains two separate hash-based dedup sets in `Storage`: one for links (by normalized URL), one for extracted items (by a content hash of the item's fields, not just its source URL, so the same content reached via two different URLs is still recognized as a duplicate). The distinction matters because the report warns against a natural misreading ([§2.7.2: States in a Node's Lifecycle](../report/rapport-english.pdf#page=19)): a node reaching the `FILTERED` state does not mean the node was rejected. It means the *links and items found on that node's page* went through deduplication; the node itself is unaffected either way. In the report's own worked example (a node inspector panel showing 201 accepted links and 70 filtered out of a page, see [§4.2.3, "Node Inspection"](../report/rapport-english.pdf#page=45)), "filtered" describes what happened to that page's outgoing links, not a judgment on the page itself.

## Observability: two tiers, one event stream

Both `CrawlLogSink` and `DebugLogSink` are ordinary broker subscribers. They don't intercept anything before it reaches other pipelines, and disabling `DebugLogSink` changes nothing about crawl behavior, only about how much of it gets recorded. `CrawlLogSink` is always active and renders the fixed node-lifecycle transitions (`CREATED → FETCHED → FILTERED → TRANSFORMED → SCORED → EXPANDED`) as structured entries carrying node ID, worker ID, and state. `DebugLogSink` is optional and subscribes far more broadly: NLP score breakdowns, full LLM request/response cycles including prompt size and parsed result counts, and network-level send/receive events. The report's worked examples of NLP scores by page type ([§4.2.8.1: NLP Logs](../report/rapport-english.pdf#page=62)) and LLM prompt-to-response traces ([§4.2.8.3: LLM Logs](../report/rapport-english.pdf#page=64)) are exactly this tier's output.

## Traceability: causal, not just chronological

`src/crawlviz/shared/trace_emitter.py` and `src/crawlviz/shared/trace_context.py` implement something distinct from ordinary logging: every significant event carries a `correlation_id` threaded through the pipelines that touch it, so a single node's entire journey (fetch, extraction, filtering, scoring, priority) can be reconstructed as one causal chain after the fact, instead of timestamp-ordered log lines that share a node ID. Trace events (`NLP_*`, `LLM_*`, `NET_*`) are stamped with a `trace_id` that the requests, processing and scoring workers bind to the node they are handling (`bind_node`), so one node has the same `trace_id` in every stage; events raised outside a node, such as the space bootstrap, get their own. `TRACE_MODE` and `TRACE_SAMPLE_RATE` (backend env vars, `full` / `0.1` by default, see `08-developer-guide.md`) control how much of this is captured, trading completeness against overhead.

The frontend implements the report's "replayability" claim ([§2.7.1: The Log as a Causal Record](../report/rapport-english.pdf#page=17)). Graph state at time *t* is a deterministic projection of the ordered event prefix up to *t*, rebuilt from an empty initial state.

An actual `DebugLogSink` trace looks like: LLM prompt construction, dispatch, network round-trip, and parsed response for one node's topic-expansion call, each line carrying the correlation ID that ties it back to a specific node.

## Replay: an event-sourced frontend, with checkpoints

The React frontend does not maintain crawl state as a value that gets mutated as WebSocket messages arrive. It maintains an **append-only event log** (`state.eventLog`) and derives all rendered state by feeding that log through a pure reducer (`crawler-ui/src/features/crawl-session/model/reducer.ts`, with one handler per event type in `applyEvent.ts`). This is the same principle [§2.7.1](../report/rapport-english.pdf#page=17) describes for the backend's causal log, implemented independently on the frontend for the UI's own replay feature.

The naive version of this, replaying the *entire* log from scratch every time the user scrubs the timeline, is what the codebase calls out as the V1 approach and explicitly moved away from, because it degrades as the event log grows (scrubbing near the end of a long crawl means replaying thousands of events on every drag of the slider). The current reducer instead **checkpoints a full state snapshot every `SNAPSHOT_INTERVAL` (200) events**, and `replayTo(index)` finds the nearest checkpoint at or before the target index and replays only the remainder:

```mermaid
flowchart LR
    subgraph EventLog["Append-only eventLog"]
        E0["e0"] --- E200["e200<br/>📍 checkpoint"] --- E400["e400<br/>📍 checkpoint"] --- E450["e450<br/>(scrub target)"] --- E600["e600<br/>📍 checkpoint"]
    end
    Seek["User seeks to e450"] --> Find["Find nearest checkpoint ≤ 450"]
    Find --> Restore["Restore state @ e400"]
    Restore --> Replay["Replay only e401..e450<br/>(50 events, not 450)"]
```

This works safely *because* a state that was handed out never changes. Events are applied to a draft (`crawlDraft.ts`) that copies a part of the state, such as the page map, the first time an event changes it, and copies it again after each checkpoint. A stored checkpoint is a plain object reference, and it is safe to hold onto because nothing it refers to is changed later. The checkpointing optimization and the immutability discipline it depends on are the same design decision, not two unrelated facts about the code.

The backend's `SNAPSHOT_FULL` message and the frontend's own checkpoints solve related but distinct problems. `SNAPSHOT_FULL` lets a browser that connects mid-crawl catch up without replaying the crawl's entire history over the wire. The frontend's internal checkpoints let an *already-connected* browser scrub backward through what it's already received without replaying its own local log from the start every time. Both exist because "rebuild state as a projection of an event sequence" is expensive to do naively at any scale, and both were added specifically once that cost became visible.

## What the UI bridge deliberately does not do

The docstrings of `TelemetryBridge` and `UIWebSocketGateway` state their boundaries. These limits keep the observability layer from adding feedback loops or hidden coupling. `TelemetryBridge` never emits events back into the `EventBroker`, never calls another pipeline, and its handler methods are synchronous by design (only the entry point and the final broadcast call are `async`, the minimum required). `UIWebSocketGateway` has no business logic; its job is accepting connections, sending the catch-up snapshot, and broadcasting, nothing else. This means the entire observability path is a one-way tap on the crawl's event stream: watching it, replaying it, or disconnecting from it cannot change what the crawl itself does.
