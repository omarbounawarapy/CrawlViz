# Changelog

All notable changes to this project are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project does not yet use semantic version tags (`pyproject.toml` is pinned at `0.1.0`), so entries are grouped under `[Unreleased]` until the first tagged release.

## [Unreleased]

### Recent changes
- While a crawl runs, the buttons in the header keep their width on a window narrower than 1480 pixels; their words ran into the edges.
- `make run` serves the UI and the API from one process at `http://localhost:8000`, and a `Dockerfile` packs both with the embedding model. `CRAWLVIZ_DATA_DIR` moves everything CrawlViz writes into one folder.
- Settings: the list of changes and the exported text name the extra request headers but no longer show their values, which can hold a password or a key.
- Blueprints and Config: unsaved edits stay when you open another page, and the browser asks before the tab is closed; they were lost without a word.
- Graph: while pages keep coming in, the graph follows them and shows names and scores; it stood still, without names, until the crawl paused.
- Landing page: its section links stay on narrow screens, the workspace picture follows the theme, and the text says what the crawler sends to the LLM and why the reference run ended.
- Settings page: pressing Enter adds an API key or saves a preset, and a chosen file that holds no settings is refused with the reason.
- Settings page: in the priority strategies' picture a bar is as long as its link's score, also for a link found deep in the site, and on a phone the charts keep a readable size and scroll sideways.
- Settings page: text boxes and sliders have their full width, a problem with a pipeline's value is written under it, and on a phone a word with an explanation no longer spreads the lines of its sentence.
- Renaming a request header to a name another header has keeps both. Before, one of the two was lost. Emptying the box of a weight asks for a number instead of setting it to 0.
- The settings page refuses 0 where a setting must be more than 0, such as the export batch size, and says so. Before, only saving showed the problem.
- A benchmark run says how many result files it has written. Before, it always said 0 unless a results folder was given.
- Benchmark audit: with only unanswered items shown, answering with a key moves to the next item. Before, the keyboard could lose its place.
- A benchmark run can only be started with a number of repeats of at least 1. Before, an empty box started it with 0.
- Benchmark results: changing the relevance threshold no longer shows the figures of the other threshold while the new ones load.
- A blueprint whose seed page names a domain that is not the base URL of a listed domain is refused with a message naming both. Before, the crawl stopped at the start with a bare `KeyError`.
- Text and controls have the size the design gives them: 13 px body text and 44 px touch targets. Before, most were drawn at 81% of it. They now also follow the text size set in the browser.
- The blueprint form checks that each starting page's domain is the base URL of a listed domain. Before, its hint asked for the domain's key, and such a crawl failed at the start.
- On a phone, the blueprint form's steps scroll to the one that is open.
- The blueprint form asks for a number when a limit's box is empty. Before, it saved a limit of 0.
- The blueprint form says when a field or domain has no name, or shares one. Before, that field or domain was lost on saving.
- JSON that is not a blueprint is refused with the reason, and pressing Create twice creates one blueprint.
- The Run page counts the extraction fields of a blueprint with a site profile. Before, it said 0.
- The blueprint form gives the two time limits in seconds, as the crawler reads them, and says how long that is. Before, it called them milliseconds, so a limit meant as 15 minutes lasted ten days. Check the limits of blueprints made with the form.
- A new blueprint starts with the backend's limits: 500 pages, depth 5 and one hour, and it stops after two minutes without progress. Before, the form filled in 120,000 pages, depth 6000 and ten days.
- A blueprint with a site profile can be saved from the form. Before, saving failed because the profile's fields have no selector of their own.
- Saving from the blueprint form keeps the parts it does not show, such as the priority strategy. Before, they were lost.
- The Data page advises starting the backend only when the backend did not answer. Before, it gave that advice for every error.
- After a start, the graph opens by itself only for someone still on the Run page. Before, it also took over from a page opened in the meantime.
- An extra request header can be removed, for one run or for good. Before, the removed header came back, also when a header preset without it was chosen. A `PUT /config` patch or an override with `fetch.extra_headers` now replaces the whole list instead of adding to it.
- The weights and provider addresses no longer offer a Remove button that had no effect after a save. A weight of 0 leaves its feature out.
- The annotation panel names a page's parent by its address instead of its internal id.
- On a touch screen the first tap on a dotted hint opens its explanation. Before, the same tap closed it again.
- The measurements panel lists how many pages each pipeline stage completed once instead of twice.
- With a gap set between uses of an API key, a call now waits for a key when all were used lately. Before, one key was used over and over.
- A crawl is refused at once, with what to do, when the provider that describes its topic has no key. Before, it failed after the model had loaded.
- A crawl can be limited by LLM tokens and by estimated cost, beside the limit on calls. Prices come from `llm_prices.json`; with them the app shows what a crawl has cost so far.
- The event list names the page each event is about, shows priorities from 0 to 100 like the graph, and gives times in your time zone instead of UTC.
- The event list and the list of a page's children draw only the rows in view, so they stay quick for crawls with thousands of events. The event list also scrolls along with a replay.
- A repeated run cannot be started before the settings it was recorded with are applied.
- Buttons, form fields, tabs and status marks look and behave the same on every page: hints stand above the box, the main button is 44 px tall, and buttons, boxes and tabs reach 44 px on touch screens.
- An error message shows the backend's own sentence, without the address and status of the call.
- The replay scrubber shows the notch that marks an error, so errors do not rest on colour alone.
- A redirect is checked against the robots.txt of the site it leads to, and waits its turn when that is another site. Before, only the address asked for was checked.
- The number of followed pages counts each page once. A page whose links were ranked in several batches counted once per batch, so runs recorded before 2026-12-24 can show more pages followed than fetched.
- The summary of a crawl that ended on its start page says why nothing was followed and what to check.
- `documents.jsonl` holds each page's own title and language and the time in UTC. Before, the title was empty, the language always `en`, and local time was marked as UTC.
- A crawl with a local model starts without a `keys.json`. Before, it failed until the file was made.
- The crawl health strip says when LLM calls could not be saved with the run, for example on a full disk.
- The graph follows a crawl whose live graph port was changed in the settings or for one run. Before, the page always listened on 8765.
- The API document (`/openapi.json`) describes the replies of the settings, preset, key, template, run and benchmark routes. The replies themselves are unchanged.
- A recorded run can start again on its recorded LLM answers, so a changed setting can be tried without new calls ("Edit and run" on the Runs page).
- `robots.txt` is read with the `protego` library: wildcards (`*`), end anchors (`$`), the longest matching rule and groups repeated for one agent now count, so pages a site forbids that way are no longer fetched. Run `make install` after updating.
- Links are followed to the address a browser would open: relative links start from the page they are on (or its `<base>`, or where a redirect ended) instead of the site's root.
- Pages that open with an XML encoding declaration are read. Before, their extraction failed and scoring saw them as empty.
- `mailto:`, `javascript:` and other links that lead to no web page are no longer queued.
- Scoring links is much faster and gives the same scores: a profiled offline crawl of 1000 pages took 15 s instead of 44 s.
- The graph connects within a second of a crawl's live feed opening. After an idle spell it could take 15 seconds and miss a short crawl.
- The long offline demo crawls for its full 180 seconds again. Its start page linked only to pages the scoring drops, so it ended after one page.
- The sample no longer offers Stop, blocks the Run page or keeps opening the live feed. A real crawl started while it plays takes its place.
- Blueprints are listed by name, so the Run page starts on the same one on every machine.
- A page opened while the backend is down loads its data by itself once the backend is up.
- A crawl that crashes while its live feed is open shows as failed in the header, and the Run page can start the next one without a reload.
- Dark theme: choose Light, Dark or System in the header. The choice is remembered in the browser.
- On a phone, the open event list takes the place of the graph instead of squeezing it.
- The graph and Run pages say why the last crawl failed, also when it ended before its live feed opened.
- The Data page opens without an error before the first crawl has stored anything.
- The Measurements panel scrolls as one and can be scrolled from the keyboard. The section names stay in view on laptop widths.
- Saving two settings, presets or API keys at the same time keeps both changes.
- A damaged `presets.json` is refused with advice, so the next save no longer overwrites it. The file is readable by its owner only.
- A provider name over 32 characters or an API key over 4096 is refused with 422.
- `BasePipeline` and the stage contracts moved from `pipelines/base_pipeline.py` and `pipelines/contracts.py` to `src/crawlviz/events/`. Import them with `from crawlviz.events import BasePipeline`. The old `pipelines/` paths are gone.
- The `llm` package lives under `src/crawlviz/llm/`: `LlmHandler`, the six provider translators, `KeyManager`, token usage, endpoints, the call budget and the typed layer. Import them with `from crawlviz.llm import ...`. The old `infrastructure/` paths are gone.
- `Link`, `Node` and `Domain` moved from `models/` to `src/crawlviz/shared/`. Import them with `from crawlviz.shared import Link, Node, Domain`. The old `models/` paths are gone.
- The shared kernel lives under `src/crawlviz/shared/`: the guarded network client, URL guard, fetch errors, trace context, log redaction, atomic writes, hashing and HTML helpers. Import them with `from crawlviz.shared import ...`. The `utils/` folder is gone, and `infrastructure/` keeps only the async file handler and the log writer.
- The `events`, `nlp`, `priority` and `offline` packages live under `src/crawlviz/`. Imports use `from crawlviz.nlp import ...` and the same form for the other three.
- `settings.json`, `presets.json`, saved blueprints and run `manifest.json` carry `schema_version`. Files without it still load, a file with a newer version is refused with an "Update CrawlViz" message, and a settings reset replaces a refused settings file. `presets.json` nests the presets under a `presets` key.
- The `pipelines.<key>` settings sections are `extract`, `fetch`, `score`, `storage`, `filter`, `prioritize`, `transform`, `debug_log` and `retry`. The old names are still read in files, presets, REST patches and live patches; a patch with both names for one section is refused. The `queues` object of `GET /status` uses the new keys.
- Unknown settings keys are refused with a message that names the key path.
- Blueprints reject a topic with no word characters.
- Landing and graph copy uses plain words.
- The dev server reload watches only `src`.
- A live crawl records each LLM call in `export/<crawl_id>/llm_calls.jsonl` (tokens, latency, attempts and outcome, without the prompt or the reply) and reports the LLM's state, tokens, cache hits and refused calls to its status board. Offline runs do not.
- `GET /api/v2/status` has `pages`, the pages found and fetched. The counts stay after the crawl ends, until the next one starts.
- New `offline_demo_long.json` blueprint for a longer offline run with two 429 episodes and an LLM call budget (see the README).
- Logs are JSON lines on stderr by default, with `ts`, `level`, `logger`, `message`, `exception` and the `crawl_id`, `node_id` and `trace_id` that are set. `CRAWLVIZ_LOG_FORMAT=text` gives readable lines and `CRAWLVIZ_LOG_LEVEL` sets the level.
- Log text has registered secrets (session token, provider keys) and credential-shaped text (`Bearer` headers, `key=` and `token=` pairs) replaced with `[redacted]`.
- `GET /health` reports that the process is up and `GET /ready` reports whether settings load and the write folders are usable, with 503 and the failed check names when not. Both need the session token.
- A provider endpoint URL with a user name, password or key is refused when saved. A settings file saved earlier with one is cleaned when loaded (the credential is removed, the file is rewritten, a warning names the provider). Keys belong in the keys store.
- Traces and scoring failure events record an error's class and HTTP status, not its text; network trace URLs drop user info, query and fragment. The scoring failure log keeps the error text with secrets masked.
- The benchmark job log masks secrets and cuts lines over 4096 characters with a ` ...[cut]` mark; a job always ends, even if its output cannot be read.
- Request validation errors (422) from every route return `{"detail": {"errors": [{"path", "message"}]}}` and never echo the submitted value. `GET /config` returns 422 with a message when the stored settings are invalid, instead of 500.
- Security and politeness hardening in progress, see SECURITY.md.
- `max_nodes` is a hard cap: a run stopped by `MAX_NODES_REACHED` fetches exactly `max_nodes` pages whatever the worker count. Failed requests do not count, so requests sent can exceed it.
- A crawl whose frontier drains stops at once with the new stop reason `FRONTIER_EXHAUSTED`, instead of waiting for `NO_PROGRESS`.
- The crawl ends when the event broker or the UI gateway ends. A stage that returns early, such as the debug log sink with debug off, no longer ends it.
- A stopped crawl no longer keeps fetching nodes that wait in a bounded fetch queue.
- `GET /status` returns the crawl id, its state and a subsystem status board, and the UI socket can send `SUBSYSTEM_STATUS`. No subsystem reports to the board yet, so every entry shows `off`.
- Token usage is read from provider responses and recorded in the LLM trace events.
- A load harness in `tests/load/` measures a crawl on a synthetic site; a 200-page smoke run is in the normal test suite.

### Added
- Multi-provider LLM support: OpenRouter, OpenAI, Anthropic, Gemini, NVIDIA (NIM), and Groq, selectable per blueprint via `scoring.params.scoring_type` / `expansion.llm_type`, behind a shared `LlmHandler` abstraction.
- Full documentation set under `docs/` (architecture, execution walkthrough, event-pipeline/semantic-scoring/resilience deep dives, algorithms, research & evaluation, developer guide, design decisions).
- Frontend V2: IDE-style shell with activity bar and docked inspector, Node Inspector with scoring breakdown, Pipeline Monitor with per-stage throughput/errors, traversal-funnel overview, filterable timeline replay, and a schema-driven configuration viewer.
- Checkpoint-based event replay in the frontend reducer, so the UI can scrub to any past point in a crawl without replaying the full event log.
- `RuntimeConfig` Pydantic schema exposed read-only via `/config` and `/config/schema` for UI introspection of tunable scoring/priority constants.
- Pydantic schema validation for assembled blueprints (`routes/blueprint_schema.py`), with translator-level tests.
- Vitest frontend test suite (reducer replay-checkpoint coverage, cross-section smoke tests) and an expanded backend `pytest` suite (248 tests).
- `.github/workflows/ci.yml` running backend (`ruff`, `mypy`, `pytest`, the behaviour pins) and frontend (`eslint`, `vitest`, `vite build`) checks on every push/PR.
- `CONTRIBUTING.md`, `SECURITY.md`.
- `make typecheck` (mypy strict), `make check-baselines` (the mypy legacy list and ruff per-file baseline may only shrink), `make format`, a wider ruff rule set, and a pytest timeout and strict markers. `make install` now installs the dev extra.

### Stabilization (2026-10-01)
Runtime defects were fixed before any crawl-policy comparison. Full list with commit hashes: [`docs/10-stabilization.md`](docs/10-stabilization.md).
- Priority: one scale for trusted and LLM-scored links; an LLM score of 0 is a score; higher-priority nodes are fetched first.
- Termination: `node.ready` resolves on every terminal failure; natural stop completes; time limits fire on a timer; shutdown is bounded.
- Budget: `max_nodes` counts fetched pages; `max_depth` limits admission.
- Isolation: a space is keyed by blueprint and model, stored as npz and json, and read-only unless `persist_space` is set; `items.db` rows are keyed by `(crawl_id, id)`.
- Contracts: blueprints are validated at load (422 on malformed input); LLM responses are typed; decision events carry plain values and a sequence number; the wire protocol lists every emitted message.
- Requests: 429 backoff keys on the HTTP status; `robots.txt` is honoured; URL identity normalizes fragments, trailing slashes and percent-encoding.
- Determinism: seeded RNG streams and explicit concurrency; the same seed gives byte-identical decision records.
- Observability: a run manifest and the UI wire stream are written to `export/<crawl_id>`; the narrative log is JSON lines.
- Export: `POST /stop` keeps rows already buffered; the exporter flushes when its task is cancelled.
- CORS: the origin regex is configurable with `CRAWLVIZ_CORS_ORIGIN_REGEX`.
- Testing: `Crawler` can be built with injectable paths and no `keys.json`; NLP scoring is testable without MiniLM through a hashing embedding engine.

### Changed
- All backend crawl pipelines migrated onto a shared `BasePipeline` (queue + worker-pool + start/stop lifecycle), replacing ad hoc per-pipeline concurrency handling.
- `TemplateManager` renamed to `BlueprintManager` to match the declarative-blueprint terminology used throughout the docs and report.
- Node-state palette and lifecycle states unified into a single 5-state enum shared by backend and frontend.

### Fixed
- Several event-subscription wiring bugs (`RetryProcessor` not subscribed to `RequestFailedEvent`, `PriorityPipeline` not subscribed to `HighScoreLinksEvent`, `LoggingPipeline`'s `StopCrawlEvent` handling, orphaned failure-event subscriptions), caught by regression tests added alongside each fix.
- `StoragePipeline` and `ExportingPipeline` correctly using their own queues/keys instead of silently dropping data.
- `Node.__lt__` guarded against comparison with non-`Node` objects.
- Unused imports flagged by `ruff` across `pipelines/canonicalization_pipeline.py`, `routes/blueprint_schema.py`, `routes/blueprint_translator.py`, and `tests/test_blueprint_schema.py`.

---

Earlier history (pre-changelog) is available via `git log`.
