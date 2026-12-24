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

- `src/App.tsx`: puts the page in the address into the frame
- `src/app/`: the frame. `Shell` (top rule and navigation), `CrawlStatusBar`, `GraphPage`, `useShownCrawl` (the live crawl, a recorded run or the sample, whichever is on screen), `sections.ts` (the list of pages), `messages.ts` (the words) and `sample/` (the synthetic crawl, started by the "Load a sample replay" link on the landing page or the "Load a synthetic sample" button on the empty graph)
- `src/features/`: one folder per feature. `crawl-session/` holds the crawl state: `model/applyEvent.ts` (what each event changes), `reducer.ts` (batches and replay), `metrics.ts`, and `hooks/useCrawlStream` (WebSocket client with backoff reconnect). The screens are `graph/` (radial tree view), `timeline/` (replay scrubber), `inspector/`, `pipeline/`, `overview/`, `run/`, `blueprints/`, `data/`, `config/`, `benchmark/`, `landing/` and `loading/`. A feature that calls the backend has its own `api.ts`, built on `shared/api`'s `request`
- `src/shared/`: code every feature may use. `api/` (`request`, `useApiResource`, `useApiMutation`), `lib/` (`format.ts` for all number and date formatting, stage error descriptions), `ui/` (shared components with CSS Modules) and `theme/` (generated design tokens)
- `src/hooks/`: `useRoute`, the page in the address
- `src/theme/`: the older JS design tokens and style factory (`components.js`) that screens not yet on CSS Modules still use

## Commands

```bash
npm run dev      # dev server
npm run build    # production build to dist/
npm run lint     # eslint
npm run preview  # preview a production build locally
```
