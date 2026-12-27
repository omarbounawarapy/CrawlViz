# Developer Guide

Setup and operation, as run on the development machine.

## Requirements

- Python 3.12+
- [uv](https://docs.astral.sh/uv/) (the project's dependency/run manager, see `Makefile`)
- Node 22.12+ (for `crawler-ui/`; running the frontend test suite specifically needs Node 22.22.2+/24.15.0+, per `jsdom`'s `engines` field)

## Install

```bash
git clone <repository-url>
cd CrawlViz
make install
```

### API keys

Link relevance scoring and topic expansion call an LLM. Seven hosted providers and a model on your own machine are supported through the same `LlmHandler` abstraction: OpenRouter, OpenAI, Anthropic, Google Gemini, NVIDIA (NIM), Groq, and Hugging Face's inference router. Pick one per blueprint with `scoring.params.scoring_type` and `expansion.llm_type`. Copy the example key file and fill in real keys for whichever provider(s) you plan to use. `keys.json` is gitignored:

```bash
install -m 600 keys.example.json keys.json
```

`src/crawlviz/llm/key_manager.py` supports multiple keys in this file and rotates between them with a cooldown policy. Listing more than one key gives the manager a small pool to draw from under load.

### Score with a model on your own machine

The provider `local` sends its requests to an OpenAI-compatible server on this machine. It needs no key, has no daily limit, and no page text leaves the machine.

1. Start the server and get a model, for example with Ollama: `ollama serve`, then `ollama pull qwen3:8b`.
2. In the blueprint editor, press "Use a model on this machine" on the Relevance step and pick the model from the list.
3. Press "Test the scoring model". It asks the model one short question and says whether it answered, or what to do: no server, model missing, wrong address, no answer in time, or an answer that is not the JSON scoring needs.

The address is Ollama's (`http://localhost:11434/v1/chat/completions`). For LM Studio, vLLM or llama.cpp, change `local` under Providers on the Config page. A server that asks for a key gets the one stored for `local`. A local model may take 5 minutes for one reply; other providers have the page timeout. `llm.request_timeout_seconds` sets one limit for all of them.

`POST /api/v2/llm/providers/{provider}/test` with `{"model": "..."}` runs the same test for any provider, at the cost of one short call.

### Pre-cache the embedding model

The NLP layer loads `sentence-transformers/all-MiniLM-L6-v2` with `local_files_only=True`. It must already be cached locally before the first crawl, or the process will fail to start the NLP service:

```bash
uv run python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')"
```

## Running it

```bash
make dev
```

Starts the FastAPI backend on `:8000` and the Vite dev server on `:5173`. The WebSocket gateway (`:8765`) is *not* started by this. It's started per-crawl, inside `crawlviz.crawl.Crawler.start()`, and only exists while a crawl is running. Open `http://localhost:5173`.

Or separately:

```bash
make dev-backend   # uvicorn crawlviz.app:app --reload --reload-dir src --port 8000
make dev-frontend  # cd crawler-ui && npm run dev
```

To use CrawlViz without working on it, `make run` builds the UI and serves it from the API, so there is one process and one address: `http://localhost:8000`. After a change to the UI, stop it and run it again: the API serves the files it found when it started, so a build made meanwhile shows an empty page.

### In a container

```bash
docker build -t crawlviz .
docker run --rm --name crawlviz -p 127.0.0.1:8000:8000 -p 127.0.0.1:8765:8765 -v crawlviz-data:/data crawlviz
```

Open `http://localhost:8000`. Add `-e CRAWLVIZ_OFFLINE=1` to try the offline demo without keys or network. Records, logs, settings, keys and blueprints are kept in the `crawlviz-data` volume. `podman` takes the same commands.

- Keep the `127.0.0.1:` in front of both ports. Whoever can reach the API can read its session token, start crawls and use your keys.
- Port 8765 has to be the same on both sides, and the same as the live-graph port in the settings: the UI connects to that number.
- The embedding model is in the image. A model on your own machine (Ollama, for example) is not at `localhost` from inside the container.

## Running a crawl

1. Select or create a blueprint via the UI's configuration screen, or drop a JSON file into `templates/` directly (see `templates/wikiMD.json` for a complete worked example matching the project report's case study, or `templates/isi.json` for a second reference).
2. `POST /run` with the template name (or use the Run screen in the UI).
3. Watch it live in the UI, or query `GET /status` from the REST API.
4. `POST /stop` to end early. This cancels the crawl task. The exporter flushes its buffer when cancelled, so rows already collected are kept. The graceful `StopCrawlEvent` path (stop conditions) takes the same flush.

### From the command line

`crawlviz` runs a crawl and reads the results without the browser or the API server. It uses the same checks, settings and folders as they do.

```bash
uv run crawlviz run offline_demo --set fetch.min_delay=2 --seed 5   # crawl a blueprint, print the run's id
uv run crawlviz runs                                                # list the recorded runs
uv run crawlviz export <run id> --format jsonl --output records.jsonl
uv run crawlviz status                                              # ask a running backend about its crawl
```

Only results go to stdout; progress and errors go to stderr. Ctrl-C stops a crawl the way the Stop button does, and a second Ctrl-C quits at once. The exit code is 0 when the command did its work, 1 when the crawl failed after it started, 2 when it was refused (wrong arguments, an invalid setting, no key) and 3 when the crawl was stopped early. `CRAWLVIZ_OFFLINE=1` works here too. A crawl started this way opens the live feed on its usual port, so do not run it beside a crawl of the API server.

## Backend API surface

| Group | Endpoints |
|---|---|
| Templates | `GET /templates`, `GET /templates/{name}`, `POST /templates?name=`, `PUT /templates/{name}`, `DELETE /templates/{name}` |
| Crawl control | `POST /run`, `POST /stop`, `GET /status` |
| Recorded runs | `GET /api/v2/runs`, `GET /api/v2/runs/{run_id}`, `GET /api/v2/runs/{run_id}/events`, `GET /api/v2/runs/{run_id}/nodes/{node_id}/explanation`, `GET /api/v2/runs/{run_id}/nodes/{node_id}/skipped-links`, `DELETE /api/v2/runs/{run_id}`, `POST /api/v2/runs/{run_id}/restore`, `GET /api/v2/runs/{run_id}/compare/{other_id}`, `GET /api/v2/runs/{run_id}/inputs`, `POST /api/v2/runs/{run_id}/rerun` |
| Extracted records (read-only) | `GET /api/v2/datasets`, `GET /api/v2/datasets/{dataset_id}/records`, `GET /api/v2/datasets/{dataset_id}/export?format=csv\|jsonl&run_id=` |
| Config | schema, values, save, presets, live apply, keys over `RuntimeConfig`, see note below |

**Running a recorded run again.** `rerun` starts a crawl with the blueprint, settings and random seed in the run's manifest, and the new manifest names the old run in `rerun_of`. To change something first, `inputs` returns the blueprint and the recorded settings as overrides of the saved ones; send them back, edited, as `overrides`. Three values come from the settings saved now: header values, which a manifest never holds, the live graph's port, and the provider addresses, because each request to them carries the API key. An offline run is refused on a live backend and the other way round. Pages that changed since, and a semantic space the first run already filled, can still make the two crawls differ.

**Reusing recorded LLM answers.** "Edit and run" offers the answers in the run's `llm_calls.jsonl` when it has any, so a changed setting can be tried without new LLM calls. Over the API, send `llm_answers` to `rerun`: `ask_model` (the default), `recorded` (no call is made and no key is needed) or `recorded_then_model` (only prompts without an answer are sent). An answer is found by the exact prompt. Other pages, another order or other groups of links make other prompts, and with `recorded` those links are ranked on their NLP score alone; the crawl health strip counts them. Temperature and token limit are not compared. Pages are still fetched from the site. The offline demo cannot do this, as it calls no model.

**Config is editable from the API and the Config page.** `config/runtime_config.py` is a validated Pydantic model; the effective values are code defaults, then `settings.json` (only the difference from the defaults is stored), then per-run overrides sent with `POST /run`. `POST /api/v2/crawls/preflight` takes the same blueprint file (or a recorded run) and overrides, starts nothing, and answers with the crawl's limits beside the safe defaults and every reason a start would be refused; the Run page shows both before the start. Pipelines copy their values at construction, so a saved change applies from the next crawl. Fields flagged `ui_apply: live` (fetch delay and jitter, backoff cap, retry limits, per-pipeline worker counts) can also be pushed to the crawl in progress with `PATCH /config/live`; anything else is rejected with 422. `GET /api/v2/crawls/{crawl_id}/settings` lists the ones the running crawl can take, with its values, and `PATCH` on the same path changes them for that crawl only, or for later crawls too with `persist`. "Change settings" above the graph uses both. Every change made through `/api/v2` is sent to the live feed as `SETTINGS_CHANGED` and recorded, so a replay shows it. Prompt wording (`prompts`) and provider request URLs (`providers.endpoints`) are settings too; the scoring output format is not editable because the response parser depends on it. On the Config page a preset or an imported file is merged into the draft, so nothing is stored before Save, and a save can be undone. `GET /config/presets/{name}/export` gives one preset as a file and `POST /config/presets/import` adds the presets of such a file under names that are free. `POST /config/validate` and `PUT /config/replace` both accept a copy of `settings.json` that carries `schema_version` and the old pipeline section names, and read it at the current version. A `schema_version` newer than this build is refused: `PUT /config/replace` answers 422 with a message telling the user to update CrawlViz, and `POST /config/validate` reports the same message with `valid: false`. Keys added or removed through `/keys` reach a running crawl immediately. Set `CRAWLVIZ_API_TOKEN` to require `Authorization: Bearer <token>` on the config and key routes (the UI sends `VITE_API_TOKEN`); unset, the API is open and should stay bound to localhost. The logging and canonicalization pipelines stay single-worker on purpose, to preserve output order.

**Secrets in endpoints, traces and logs.**
- `GET /config/providers/{provider}/models` lists the chat models the provider offers now, with context size and price where it gives them; the blueprint editor offers them under each model field. The list is asked of the server the provider's requests go to and kept for an hour. OpenRouter, Hugging Face and NVIDIA answer without a key; the others need one stored.
- `POST /blueprints/propose-extraction` takes 1 to 3 page addresses, a provider and a model, and returns extraction fields for pages like them. The pages are fetched under the crawl's own rules (public addresses, `robots.txt`, User-Agent, pause). The model sees a short outline of each page (`src/crawlviz/extract/page_outline.py`), never the page itself. Every selector is run on the pages: the ones that fail go back to the model once, and those that still fail are returned under `left_out` with the reason. One proposal costs one or two LLM calls.
- A `providers.endpoints` URL must not contain a user name, password or key (including a key-like query value such as `?api_key=`). Saving one is refused with 422. A `settings.json` saved earlier with one is cleaned when it is loaded: the credential part is removed, the file is rewritten and a warning names the provider. Put keys in the keys store (`/keys`).
- Trace events and scoring failure events record an error's class and HTTP status, not its text. Network trace URLs drop user info, query and fragment. The scoring failure log line keeps the error text with secrets masked. The masking rules are in `config/redaction.py`.
- The benchmark job log masks secrets (Authorization and Cookie headers, Bearer and Basic tokens, key-like names and query values) before it is shown or saved, and cuts a line over 4096 characters with a ` ...[cut]` mark. A job ends even if its output cannot be read.
- A request validation error (422) from any route returns `{"detail": {"errors": [{"path", "message"}]}}` and never echoes the submitted value. `GET /config` returns 422 with a `message` when the stored settings are invalid, instead of 500.

**Archived pages.** `documents.jsonl` in a run folder holds every page the crawl fetched, one JSON object a line: `text` is the page's HTML as received, `title` and `language` are what the page itself says (`language` is null when it says nothing), and `retrieved_at` is in UTC. Runs from before 2026-12-24 have an empty title, always `en`, and local time marked as UTC.

**LLM prices and limits.** `llm.max_calls_per_crawl`, `llm.max_tokens_per_crawl` and `llm.max_cost_usd_per_crawl` cap one crawl. At a cap the crawl goes on, and further links are scored without the LLM. Calls already sent still finish, so tokens and cost can end a little above their cap. Prices change too often to ship, so the cost comes from `llm_prices.json` beside `settings.json`, in US dollars per million tokens:

```json
{
  "schema_version": 1,
  "as_of": "2026-12-24",
  "prices": {
    "openai": { "your-model": { "input_usd_per_million": 0.5, "output_usd_per_million": 1.5 } }
  }
}
```

Local models are free. Any other model without a price has no cost estimate, and a crawl with a cost limit is refused until both of its models, for scoring and for topic expansion, have one. The file is read when a crawl starts.

**Recorded LLM calls.** A run folder holds `llm_calls.jsonl`: one line for each LLM call, with the prompt, the reply, the model, tokens, time, attempts and outcome. The "Why" tab reads it to show how a page was scored. Prompts hold text of the crawled pages, so only the owner may read the file, keys are masked, and a prompt or reply is cut at 200,000 characters. An offline run records its scripted answers under the provider `offline`. When a record cannot be written, for example on a full disk, the answer is still used and the crawl health strip says that calls are missing.

**Exported records.** A dataset holds the records of one site and blueprint. Its export has the extracted fields first, then these columns:

| Column | What it holds |
|---|---|
| `url` | address of the page |
| `run_id` | the crawl that saved the record |
| `run_mode` | `live`, `offline` (scripted scores, no network) or `cached` (LLM answers from an earlier run); empty when the run did not record it or its files were deleted |
| `score` | the LLM's relevance score of the page, 0 to 100; empty when the LLM was not asked, and for records saved before scores were stored |
| `saved_at` | when the record was saved, ISO 8601 in UTC |

An extracted field with one of these names is exported as `<name>_field`. In a CSV file, text that a spreadsheet would run as a formula (it starts with `=`, `+`, `-` or `@`) gets an apostrophe in front. JSONL keeps the text as it is, and lists stay lists.

## Testing

**Backend:** 248 tests across 26 files, all passing. A full run takes about 70 seconds on the development machine:

```bash
uv run pytest
```

Tests write only under pytest's `tmp_path`. A `Crawler` can be constructed without `keys.json` (`test_construction_needs_no_keys_and_writes_only_under_tmp` in `test_event_wiring.py`).

`test_event_wiring.py` is worth reading even if you're not modifying this codebase. It is a regression suite that encodes earlier defects (e.g. `TestCascadeSubscriptionGap`, which asserts that `PrioritizeStage` receives `HighScoreLinksEvent`). `test_runtime_invariants.py` covers the runtime guarantees fixed during the stabilization phase; see [`10-stabilization.md`](10-stabilization.md).

**Load harness.** `tests/load/` runs a real `Crawler` on a synthetic site and measures it. Only the outside world is replaced, as in offline mode: the site is a `SiteScript` served without a network, the LLM is `ScriptedLlm` and the embeddings are hashed. Every stage, queue and the event broker are the production ones. One run records:

- pages fetched, wall time and pages per second;
- peak resident memory of the process (`getrusage`);
- event-loop lag (p50, p99 and max in milliseconds), taken from a task that wakes every 10 ms and records how late it was;
- the stop reason, and how many events of each type were emitted.

Run one crawl and judge it against the limits in `tests/load/budget.json`:

```bash
uv run python -m tests.load.run --pages 200 --run smoke --report smoke.json > /dev/null
```

`--run` names an entry of `budget.json` (`smoke` or `full`). The report is a JSON file, so the crawler's debug trace on standard output can be discarded. The exit status is 0 within budget, 1 when a limit is broken (each one is printed on standard error) and 2 when the crawl timed out or ended before its page budget. Each run is a process of its own, because peak memory is a per-process maximum.

Two tests in `tests/load/test_load_runs.py` use the harness:

- The 200-page smoke run is part of the normal `uv run pytest`. The crawl takes about two seconds and the test about six on a warm machine; the first run after an install can take about a minute.
- The 50,000-page run takes hours, so it is skipped unless `CRAWLVIZ_LOAD_FULL=1` is set. It is marked `slow`, so `make check-changed` skips it too.

The `smoke` limits are about five times a measured 200-page run. The `full` limits (7200 s, 5 pages per second, 8192 MB, loop lag p99 1000 ms and max 10000 ms) are generous placeholders that have not been calibrated against a measured 50,000-page run. A pass on the full run means only that it stayed inside them.

**Frontend:** `crawler-ui/` has `vitest` and `@testing-library/react` configured, with tests present for the reducer (`features/crawl-session/model/reducer.test.ts`) and the app shell (`App.test.tsx`):

```bash
cd crawler-ui && npm test
```



## Configuration reference

| Variable | Where | Default |
|---|---|---|
| `CRAWLVIZ_CORS_ORIGINS` | backend env | `http://localhost:5173` (exact origins, comma-separated) |
| `CRAWLVIZ_CORS_ORIGIN_REGEX` | backend env | any `localhost` or `127.0.0.1` port, so Vite's fallback ports work. Set to an empty string for a deployment that should allow only `CRAWLVIZ_CORS_ORIGINS` |
| `CRAWLVIZ_DATA_DIR` | backend env | the repository. The folder for records, logs, saved spaces, settings, keys and blueprints; a new one starts with the bundled blueprints |
| `CRAWLVIZ_LISTEN_HOST` | backend env | loopback only. The interface the API and the live feed listen on; meant for a container |
| `VITE_API_BASE_URL` | `crawler-ui/.env.local` | `http://localhost:8000`. Empty in a build the API serves (`make run`): the UI then calls the address it was loaded from |
| `VITE_WS_URL` | `crawler-ui/.env.local` | none: the UI asks the backend for the live feed address, so a changed port is followed. Set it when the browser reaches the feed through another address |
| `TRACE_MODE` / `TRACE_SAMPLE_RATE` | backend env | `full` / `0.1`, see `src/crawlviz/shared/trace_emitter.py` |

Scoring thresholds (`LOW`/`HIGH` bucket cutoffs), the embedding model name, and export batching are the defaults in `config/config.py`; the Config page overrides them without editing the file.

### Stored files and their versions

Every file CrawlViz writes carries an integer `schema_version`, currently 1 for all of them (`src/crawlviz/contracts/stored_formats.py`).

| File | Shape |
|---|---|
| `settings.json` | the settings patch, plus `schema_version` |
| `presets.json` | `{"schema_version": 1, "presets": {"<name>": <settings patch>}}` |
| saved blueprints in `templates/` | the blueprint, plus `schema_version` |
| `manifest.json` of a run | the manifest, plus `schema_version` |

- A file without `schema_version` is version 0. It loads and is migrated in memory; nothing is written back until the file is saved again. An old `presets.json`, which was `{"<name>": <patch>}`, is read as the `presets` object.
- A file with a newer version than the running build is refused. The message names both versions and says to update CrawlViz.
- A refused or damaged `settings.json` stops the settings from loading. A full settings reset from the Config page replaces it without reading it.

### Settings sections and unknown keys

The `pipelines.<key>` sections are `extract`, `fetch`, `score`, `storage`, `filter`, `prioritize`, `transform`, `debug_log` and `retry`. The older names `processing`, `requests`, `scoring`, `filtering`, `priority`, `transformation` and `debugging` are still read in `settings.json`, in presets, in REST patches and in live patches, and are stored under the new names. A patch that holds one section under both its old and new name is refused, and the message names both keys. The `queues` object of `GET /status` uses the new keys.

Settings models reject keys they do not define. The error names the path, for example `pipelines.fetchh`, so a misspelt setting is reported instead of ignored.

## Logging and health checks

Logs go to stderr, configured once by `src/crawlviz/shared/logging_setup.py` when the API or a crawl starts. Two environment variables control them:

| Variable | Values | Default |
|---|---|---|
| `CRAWLVIZ_LOG_FORMAT` | `json` (one JSON object per line) or `text` (one readable line) | `json` |
| `CRAWLVIZ_LOG_LEVEL` | a level name such as `DEBUG`, `INFO` or `WARNING` | `INFO` |

Any other value stops startup with an error that names the variable. uvicorn's own loggers use the same format.

A JSON line has `ts` (UTC, ISO 8601, milliseconds), `level`, `logger` and `message`. An `exception` field holds the traceback when the record has one. `crawl_id`, `node_id` and `trace_id` are added when they are set for the code that logged and left out otherwise. `crawl_id` is bound for the whole run; `trace_id` and `node_id` are bound per node by the stages. In `text` format the ids are appended as `[crawl_id=... node_id=... trace_id=...]`.

`src/crawlviz/shared/redaction.py` removes secrets from the message and the traceback before a line is written, in two ways:

- Registered values: the session token at startup, and provider keys when a crawl starts or a key is added through `/keys`. Every exact occurrence becomes `[redacted]`. Values shorter than 8 characters are not registered.
- Credential shapes: `Authorization: Bearer ...` and `key=`, `token:`, `secret=` or `password=` pairs with a value of 8 or more characters, such as a `?key=` in a provider URL, are redacted even if never registered.

Two probe routes report on the process:

| Route | Answers |
|---|---|
| `GET /health` | `{"status": "ok"}` whenever the process runs. It reads and writes nothing. |
| `GET /ready` | 200 with `{"ready": true, "checks": [...]}` when the stored settings load and every folder a crawl writes to exists or can be created and is writable. Otherwise 503 with the same shape, and each failed check has `ok: false` and a `detail` saying what to fix. |

The checks are named `settings`, `settings_dir`, `items_db_dir`, `export_dir`, `log_dir`, `debug_dir`, `space_store_dir` and `presets_dir`. `/ready` never creates a folder. Both routes need the session token (`Authorization: Bearer <token>`) and pass the Host and Origin checks like every other route. The behaviour is covered by `tests/events/test_logging_pipeline.py`, `tests/api/test_logging_wiring.py`, `tests/shared/test_traceability_logging_setup.py` and `tests/api/test_health_routes.py`.

### Subsystem status

`Crawler` builds one `StatusBoard` (`src/crawlviz/telemetry/status_board.py`) for each crawl and keeps it as `crawler.status_board`. The board holds one entry for each of six subsystems: `embedder`, `space`, `llm`, `fetch`, `robots` and `export`. An entry has a `state` (`off`, `starting`, `ready`, `waiting` or `failed`), a `reason` code, the time it entered that state and facts specific to the subsystem. A subsystem reports to the board through the `StatusReporter` it is given; `Crawler(status_reporter=...)` accepts another reporter, and `NullStatusReporter` turns the board off.

The board is read in two places:

- `GET /status` returns it as `board`, together with `crawl_id` and `crawl_state`. After a crawl ends, `board` keeps that crawl's last state until the next crawl starts.
- The crawl WebSocket sends a `SUBSYSTEM_STATUS` message (`docs/crawl_messages.ts`) whenever an entry changes, at most once every 250 ms for each subsystem.

No stage or service reports to the board yet. A new `StatusBoard` has every subsystem `off`, and that is what `/status` and the WebSocket show today. The plumbing is in place so each subsystem can be wired in on its own.

## Development workflow

```bash
make quick            # while you work: lint, mypy and the fast tests for uncommitted changes
make check-changed    # before review: the same for every file your branch changed
make check-backend    # everything for the Python side
make check-frontend   # everything for the UI
make check            # before a merge: both sides, what CI runs
make test-fast        # backend tests without the slow ones and the pins
make test-slow        # the slow backend tests
make test-pins        # the behaviour pins
make check-baselines  # no module is exempt from mypy, and the ruff baseline did not grow
```

`pyproject.toml` targets `py312` and uses `ruff` at 100-char line length, with the rule sets E, W, F, I, UP, B, SIM, N, RUF, C90 (complexity 10) and PL. mypy runs in strict mode on the source, the tests and the tools, with no module exempt. Ruff violations that existed when a rule was switched on are listed in `[tool.ruff.lint.per-file-ignores]`. That list may only shrink, and a listed file hides new violations of the same kind, so clean a file and remove its entry when you touch it.

pytest reads `pytest.ini`: it imports from the repo root (no `PYTHONPATH`), rejects unregistered markers (`slow`, `pins`, `e2e`, `method_guard`) and fails a test after 300 seconds. `make quick` and `make check-changed` skip tests marked `slow`; `make check-changed` runs the pins and method guards when a method file changed, and `make quick` only says that they are due. Both find the tests by following imports (`tools/import_graph.py`): a name taken from a package counts as an import of the module that defines it, not of everything the package exports. The 36 pins took 43 seconds on a quiet machine, and several minutes when other jobs shared it.

### CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests. The `changes` job reads which side a pull request touches (`tools/ci_areas.py`), and the jobs of the other side are skipped; a push to `main` runs both. A path that no rule names counts as backend. The jobs:

| Job | What it checks |
|---|---|
| `py-static` | ruff, `ruff format --check` and mypy; on pull requests also `tools/check_baselines.py --base origin/main` |
| `py-tests` | two jobs side by side: the fast tests and the slow ones, both without the pins |
| `pins` ("Method pins (behaviour goldens)") | `pytest -m pins`, then that `tests/pins` is unchanged after the run |
| `ui` | ESLint, the CSS and HTML linters, Prettier, `tsc`, vitest and the production build |
| `commit-titles` | the titles of the pull request's own commits follow the convention (pull requests only, skipped for dependabot; not required) |

The two required checks are `backend` and `frontend`. `backend` passes only if `py-static`, `py-tests` and `pins` all pass or are skipped, and `frontend` only if `ui` does; both fail if `changes` fails. Each check step runs even after an earlier check fails, so a single run lists every failing check. A failed setup step (checkout, the Python setup action, `npm ci`) skips the checks and fails the job. A red `pins` job means the behaviour pins moved: the code now produces different output from the goldens. Do not edit the goldens to make it pass; see `tests/pins/README.md`.

The Python jobs use the composite action `.github/actions/setup-python`. It installs with `uv sync --locked --extra dev` (this fails if `uv.lock` is out of date) and then checks that the interpreter matches `.python-version`. That file is the only place the Python version is set (3.12); the action has no version input.

Dependency audits run in `.github/workflows/audit.yml`, daily and on pull requests that change a dependency file. They are not required checks, so a new advisory does not block unrelated pull requests. The npm audit reads `package-lock.json` and does not install packages.

## Project layout

| Path | Contents |
|---|---|
| `src/crawlviz/cli/` | The `crawlviz` command, over the same services as the API |
| `src/crawlviz/app/` | FastAPI app (`crawlviz.app:app`) and the console script that serves it |
| `src/crawlviz/api/` | REST routers: templates, run control, extracted records, config, keys, benchmark jobs |
| `src/crawlviz/crawl/` | Crawl controller, composition root, stage registry (`STAGES`), event broker and registry, bootstrap, stop controller |
| `src/crawlviz/fetch/` | Fetch and retry stages, robots.txt, per-host pacing |
| `src/crawlviz/extract/` | Link and item extraction, canonicalisation, filtering, transforms |
| `src/crawlviz/scoring/` | Score stage, `ScoringService`, `ResultMapper` |
| `src/crawlviz/priority/` | Prioritize stage and the three named priority strategies |
| `src/crawlviz/storage/` | `Storage`, the storage and export sinks, export tables |
| `src/crawlviz/nlp/` | `NLPService`, embedding engine, vector space, link features, space bootstrap |
| `src/crawlviz/llm/` | LLM handler, the provider translators, the providers' model lists and a connection test, key manager, endpoints, call budget, token usage, prompts, and the typed layer (`LlmClient`, request and response types, JSON output validation, prompt registry, call recorder, cost table) |
| `src/crawlviz/events/` | Event types, one module per stage, plus `BasePipeline` and the stage contracts (`base_pipeline.py`, `stage_contracts.py`) |
| `src/crawlviz/telemetry/` | WebSocket gateway, telemetry bridge, server-side state snapshot, status board, crawl and debug log sinks |
| `src/crawlviz/runs/` | Event recorder, run manifest and its redaction |
| `src/crawlviz/contracts/` | Stored-format versions, wire messages, the settings migration, subsystem status |
| `src/crawlviz/config/` | Runtime config schema, persisted settings, paths, blueprint schema and translator |
| `src/crawlviz/shared/` | `Link`, `Node`, `Domain`, guarded network client, URL guard, fetch errors, trace context and emitter, logging setup, log redaction, atomic writes, hashing and HTML helpers |
| `src/crawlviz/offline/` | Offline doubles: scripted LLM, demo session, site script |
| `src/crawlviz/benchmark/` | Frozen-graph benchmark, judges, audit, analysis |
| `templates/` | JSON blueprint examples (`wikiMD.json`, `isi.json`, the offline demos) |
| `tests/` | pytest suite |
| `docs/` | These guides and `crawl_messages.ts` (WS wire protocol) |
| `crawler-ui/` | React/Vite frontend |

**Where things moved.** The backend is moving into `src/crawlviz/` one package at a time. `contracts`, `events`, `llm`, `nlp`, `priority` and `offline` are there now, so import them as `from crawlviz.llm import ...` and the same form for the others. The other packages in the table still sit at the repository root and import as before.
