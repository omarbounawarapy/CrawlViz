# Standards guide

Each code has a rule, an example and the way it is checked. "Planned" means
the automatic check does not exist yet. Until then a reviewer checks it by hand. Checks named without "planned" run in `make check`
and CI.

Sources:
- Clean-code principles: DRY, KISS, YAGNI, SRP, Boy Scout.
- W3C HTML and CSS validity, and WCAG 2.2.
- Google's Core Web Vitals thresholds.
- ISO 9241-11, 9241-110 and 9241-210.
- Apple's Human Interface Guidelines principles: simplicity, familiarity, agency, hierarchy.
  Liquid Glass and the SF fonts are left out, because they conflict with DESIGN.md and the
  fonts are licensed for Apple platforms only.
- FAIR4RS.

## Architecture

| Code | Rule | Example | Checked by |
|---|---|---|---|
| ARCH-1 | Group by feature or domain (`src/crawlviz/<domain>/`, `crawler-ui/src/features/<f>/`), not by file type. | `crawler-ui/src/features/graph/hooks/useZoomBehavior.ts`, not `src/hooks/useZoomBehavior.js` | review |
| ARCH-2 | Other areas use a feature only through its public `index.ts` or `__init__.py`; no deep imports. | `import { GraphView } from "../graph"`, not `"../graph/GraphView"` | ESLint `no-restricted-imports` (`crawler-ui/src/lint/featureBoundaries.js`) |
| ARCH-3 | Component at most 250 lines, module 400, function 50, complexity 10. Split by responsibility. | `GraphView.jsx` is a small component; the d3 plate, the keys and the derived view are modules beside it | ESLint `max-lines` (a warning); ruff C901 (complexity 10) and PLR0915 (50 statements) in `make lint` and CI; review |
| ARCH-4 | Containers (hooks, services) own data and side effects; presentational components take props and never import `api`. | `useBlueprints()` fetches; `BlueprintList` renders props | lint rule: no `api` imports under `components/` (planned) |
| ARCH-5 | Dependencies point one way: app, api, features or domains, shared. No cycles; no lazy imports to dodge one. | `src/crawlviz/crawl/boot_strapper.py` must not import `crawlviz.api` | import-linter in CI |
| ARCH-6 | Extend through registries or entry points. Each list (strategies, transforms, profiles, providers, stages) has one source. | A new priority strategy registers through an entry point and shows up in the schema and UI without editing `crawler.py` | review; registry tests |

## Code

| Code | Rule | Example | Checked by |
|---|---|---|---|
| CODE-1 | DRY: no logic in two places. | One `parse_llm_json()` instead of six copies in the translators | review |
| CODE-2 | KISS: simplest design that meets the need; a library when it removes real code. | `websockets.broadcast` instead of a hand-written send loop; no faiss for a few thousand vectors | review |
| CODE-3 | YAGNI: build what a requirement asks for. | A feature exists because a requirement in `docs/ux/requirements.md` names it | review |
| CODE-4 | Boy Scout: leave touched files cleaner; delete dead code in its own commit. | Unused `VectorSpace` helpers are removed in their own commit | review, ruff unused rules |
| CODE-5 | No swallowed errors: log with context, then re-raise or surface to the user. | `except Exception: pass` is never acceptable; a failed robots.txt fetch is logged and fails closed | ruff BLE/S110 (planned), review |

## Naming

| Code | Rule | Example | Checked by |
|---|---|---|---|
| NAME-1 | Names say why a thing exists and what it does. No cryptic abbreviations; single letters only for loop indices and d3 datums. | `def _on_page_fetched(self, event, writer)`, not `def _x(self, e, w)` | ESLint `id-length` (planned); ruff N (pep8-naming) in `make lint` and CI; review |
| NAME-2 | No magic numbers: named constants in the owning module, or config fields. | `DENSITY_RADIUS_DEFAULT = 0.3` in the owning module, not `0.3` in five files | ESLint `no-magic-numbers` (planned); ruff PLR2004 in `make lint` and CI (not applied under `tests/`) |
| NAME-3 | `get_` in memory, `load_`/`save_` disk, `fetch_` network. REST client: `fetchX`, `createX`, `updateX`, `deleteX`, `startX`/`stopX`. | `fetchCrawlStatus()` for a GET, `scoreAudit()` for the POST that was named `fetchAuditScore` | review |
| NAME-4 | Domain terms come from `docs/glossary.md` ("blueprint", "seed page" vs "random seed"). | The UI says "blueprint" and so do the API, the errors and the glossary | review against `docs/glossary.md` |
| NAME-5 | Pipeline parts: `<Verb>Stage`, `<Noun>Sink`, `<Noun>Observer`, `<Noun>Controller`; one snake_case key for module, config, wire and UI; events `<Stage><Subject?><PastVerb>Event`, failures `<Stage>FailedEvent`. | `RequestsPipeline` becomes `FetchStage`, with config key `fetch`, wire stage `fetch` and UI label "Fetch" | review; registry test |

## Language

| Code | Rule | Example | Checked by |
|---|---|---|---|
| PY-1 | `mypy --strict` and ruff clean, PEP 8, full type hints; `Any` only at JSON boundaries with a comment. | `def score_links(self, links: list[Link]) -> list[ScoredLink]:` | `make lint` (ruff) and `make typecheck` (mypy `--strict`) in CI; modules on the mypy legacy list and files in the ruff baseline may only shrink, which `make check-baselines` enforces |
| TS-1 | TypeScript `strict` and `noUncheckedIndexedAccess`; no `any`; explicit prop interfaces; API types generated. | `interface GraphControlsProps { query: string; onQueryChange(next: string): void }` | `tsc --noEmit`, typescript-eslint strict |

## Markup and styling

| Code | Rule | Example | Checked by |
|---|---|---|---|
| HTML-1 | Semantic landmarks, one `h1` per route, real `a`/`button`/`form`/`fieldset`, W3C valid. | Shell navigation is `<a href="#/run" aria-current="page">`, not a `<button>` | html-validate, axe, jsx-a11y |
| CSS-1 | Colour, spacing, type and radius only from tokens generated from DESIGN.md. | `color: var(--color-ink)`, not `color: "#0f1b2d"` | Stylelint colour rule; token build (planned) |
| CSS-2 | CSS Modules beside the component, nesting at most one level, logical properties, `rem` type; inline style only for data-driven values. | `GraphControls.module.css` beside `GraphControls.tsx`; `margin-inline-start`, not `marginLeft` | Stylelint, review |
| CSS-3 | Explicit size or `aspect-ratio` on media and canvas; `contain` on independent panels. | The graph canvas has a fixed `aspect-ratio`; the inspector panel uses `contain: layout paint` | Lighthouse CLS (planned) |

## Accessibility and performance

| Code | Rule | Example | Checked by |
|---|---|---|---|
| A11Y-1 | WCAG 2.2 AA. Contrast 4.5:1 text, 3:1 UI and graph marks, both themes. Targets at least 24px, 44px for primary and coarse-pointer controls. | Graph marks reach 3:1 against the paper in both themes | token contrast check, axe |
| A11Y-2 | Keyboard operable with visible focus; reduced motion honoured; nothing hidden at 400% zoom or 360px. | At 360px the timeline controls move into an overflow menu instead of `display: none` | Playwright at 360px and 400% zoom (planned), axe |
| PERF-1 | LCP at most 2.5 s, INP at most 200 ms, CLS under 0.1 on the 3000-node fixture; bundle budget held. | Graph search stays under 200 ms INP at 3000 nodes | Playwright with web-vitals, Lighthouse CI (planned) |
| PERF-2 | Lists over 200 items virtualised; search inputs deferred or debounced; expensive derivations memoised. | The timeline event list is windowed; graph search uses `useDeferredValue` | review, perf tests |
| PERF-3 | Backend: no blocking work on the event loop; hot paths vectorised or batched; nothing O(n²) per page or event without a design review. | Link features are one matrix product per page, not a Python loop over the space | load harness budget (planned), review |

## Testing

| Code | Rule | Example | Checked by |
|---|---|---|---|
| TEST-1 | A bug fix starts with a test that fails before the fix. | The rate-limit race fix lands with a test that fails on the old code | review |
| TEST-2 | Behaviour pins pass unchanged; an update needs `--update-pins`, a reason and a method review. | A refactor commit leaves `tests/pins/` golden files byte-identical | `uv run pytest -m pins`, run in CI with a check that the goldens did not change |
| TEST-3 | Coverage only goes up; new logic has unit tests; core user tasks have E2E tests. | New hooks and models get unit tests; "start a crawl" has an E2E test | coverage ratchet in CI (planned) |

## Security and ethics

| Code | Rule | Example | Checked by |
|---|---|---|---|
| SEC-1 | Token on every route; Host and Origin checked; JSON content type enforced; WebSocket origins allowlisted. | A cross-origin `POST /stop` from another site is rejected | security tests, security review |
| SEC-2 | Untrusted input bounded: SSRF and redirect checks, size caps, path sanitising, regex input caps, prompt data delimited. | A seed that redirects to `169.254.169.254` is blocked | security tests, security review |
| SEC-3 | Secrets never reach logs, manifests, traces or UI; `keys.json` mode 0600. | Manifests show `Authorization: [redacted]` | tests, security review |
| ETH-1 | robots.txt (5xx fails closed), Crawl-delay, per-host rate limit, Retry-After, honest User-Agent with contact, safe default limits. | Four workers still send at most one request per `min_delay` to a host | politeness tests |

## LLM and observability

| Code | Rule | Example | Checked by |
|---|---|---|---|
| LLM-1 | LLM calls go through `LlmClient` with typed request and response; output validated with pydantic, one repair attempt. | `LlmResponse.parsed` is a validated `ScoredLinks` model, or the call is retried once with the error | tests, review |
| LLM-2 | Prompts in `prompts/<id>.md` with front matter; rendered-prompt hashes in every manifest; prompt changes run the golden replay. | `prompts/scoring.md` front matter carries `id` and `version`; the manifest records `{"scoring": "<sha>"}` | golden render and replay tests (planned) |
| LLM-3 | Every call records tokens, cost, latency, attempts, cache hit and outcome. | `/status` shows tokens in and out, cost and malformed-answer rate for the run | tests |
| OBS-1 | Structured JSON logs with `crawl_id`, `node_id`, `trace_id`. | Every log line is JSON with `crawl_id` | tests on the log formatter |
| OBS-2 | Long-running or failure-prone subsystems report state in `SUBSYSTEM_STATUS`, and the UI shows it. | The health strip shows "Embedding model: loading (cpu)" during a cold start | E2E (planned) |

## Contracts

| Code | Rule | Example | Checked by |
|---|---|---|---|
| CONTRACT-1 | Stored files and wire messages carry `schema_version` or `protocol` with a migration chain; config models forbid unknown keys. | A settings file from the previous version loads and migrates | migration tests |
| CONTRACT-2 | REST endpoints declare `response_model`; OpenAPI, wire and config-fixture types are generated; CI fails on drift. | `crawler-ui/src/shared/api/openapi.ts` is regenerated, and CI fails if it is stale | drift check in CI (planned) |

## User experience

| Code | Rule | Example | Checked by |
|---|---|---|---|
| UX-1 | ISO 9241-110: task-fitting, self-describing copy; every error says what happened and what to do next; no raw errors shown. | "The blueprint 'isi' was not found. Pick one from the list or create it." instead of a raw 404 | review, heuristic review |
| UX-2 | HIG principles: undo for destructive actions, `ConfirmButton` for confirmations, hierarchy, progressive disclosure, familiarity. | Deleting a preset shows an undo toast | E2E, review |
| UX-3 | ISO 9241-210/11: changes trace to `docs/ux/requirements.md`; usability goals re-measured each phase. | Each phase adds an entry to `docs/usability-log.md` | usability review |
| I18N-1 | All formatting through `shared/lib/format.ts` (Intl); user-facing strings in per-feature catalogs. | `formatCount(1234)` gives "1,234" in en and "1 234" in fr | unit tests |

## Research and FAIR4RS

| Code | Rule | Example | Checked by |
|---|---|---|---|
| REPRO-1 | Seeds, model revisions, prompt hashes, weights, versions, hardware and footprint in the manifest; PROTOCOL.md append-only. | The manifest records the MiniLM revision hash and the torch version | manifest tests |
| FAIR-1 | CITATION.cff, codemeta.json, semver releases, data cards and licences kept in sync. | The version in `CITATION.cff` matches `pyproject.toml` | CI sync check (planned) |
| DOC-1 | Docs change in the same PR as the behaviour; every documented command has been run. | The README quickstart includes the model download step, and it was run | review |

## Git

| Code | Rule | Example | Checked by |
|---|---|---|---|
| GIT-1 | Title-only commit messages without trailers; no amend, rebase or force-push after review. | A title and nothing else: no body, no trailers | `tools/commit_msg_check.py`, review |
| GIT-2 | Titles follow `<Area>: <what is now true or what changed>`; no standards codes, phases, task numbers or "done". | `Robots: a 5xx robots.txt blocks the host until it recovers` | `commit_msg_check.py` |
| GIT-3 | Small controlled commits: one logical change each, green on its own; redesigns land incrementally, never as one bulk change. | The pipeline rename is a series: add aliases, move each stage, remove aliases | review, commit size check |
