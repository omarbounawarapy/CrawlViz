# crawler-ui

React + Vite frontend for CrawlViz: the live graph view, timeline,
metrics, and the Templates / Run / Validation screens. Plain JS
(no TypeScript) -- see `../docs/crawl_messages.ts` for the WebSocket
message contract this consumes.

## Setup

```bash
npm install
npm run dev      # http://localhost:5173, expects the backend on :8000/:8765
```

See the root `README.md` for running the backend alongside it (`make
dev` from the repo root runs both).

Copy `.env.example` to `.env.local` to point at a non-default backend:

```bash
cp .env.example .env.local
```

## Structure

- `src/App.jsx`: shell, hash router, top-level WebSocket-fed state
- `src/app/Shell.jsx`: the page shell and navigation
- `src/features/`: one folder per feature. `crawl-session/` holds the crawl state: `model/reducer.js` (event to state, and the replay engine), `eventNormalizer.js`, `metrics.js`, and `hooks/useCrawlStream` (WebSocket client with backoff reconnect). The screens are `graph/` (radial tree view), `timeline/` (replay scrubber), `inspector/`, `pipeline/`, `overview/`, `run/`, `blueprints/`, `data/`, `config/`, `benchmark/`, `landing/` and `loading/`. A feature that calls the backend has its own `api.ts` (`run/` so far)
- `src/shared/`: code every feature may use. `api/` (`request`, `useApiResource`, `useApiMutation`), `lib/` (`format.ts` for all number and date formatting, stage error descriptions), `ui/` (shared components with CSS Modules) and `theme/` (generated design tokens)
- `src/hooks/`: `useDemoMode` (synthetic event generator, started by the "Load a sample replay" link on the landing page or the "Load a synthetic sample" button on the empty canvas) and `useRoute`
- `src/api/client.js`: the older REST client; calls move to each feature's `api.ts`
- `src/theme/`: the older JS design tokens and style factory (`components.js`) that screens not yet on CSS Modules still use

## Commands

```bash
npm run dev      # dev server
npm run build    # production build to dist/
npm run lint     # eslint
npm run preview  # preview a production build locally
```
