.PHONY: audit hooks model clean-runs install dev dev-backend dev-frontend format clean \
	lint lint-backend lint-frontend typecheck typecheck-backend typecheck-frontend \
	run check-baselines test test-backend test-frontend test-fast test-slow test-pins \
	quick check-changed check-backend check-frontend check

install:
	uv sync --extra dev
	cd crawler-ui && npm install

# Installs the git hooks from lefthook.yml (pre-commit checks, commit title check).
hooks:
	cd crawler-ui && npx lefthook install

# Downloads the sentence-transformers model once (needs network). Crawls load it with
# local_files_only, so run this before the first real crawl; offline mode does not need it.
model:
	uv run python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')"

# Runs the FastAPI API (:8000), the crawl WebSocket gateway (:8765,
# started per-crawl -- see src/crawlviz/crawl/crawler.py), and the Vite dev server
# (:5173) together. Ctrl+C stops both.
dev:
	@trap 'kill 0' EXIT; \
	$(MAKE) dev-backend & \
	$(MAKE) dev-frontend & \
	wait

dev-backend:
	uv run uvicorn crawlviz.app:app --reload --reload-dir src --port 8000

dev-frontend:
	cd crawler-ui && npm run dev

# Builds the UI for the API's own address and serves both from one process (:8000).
run:
	cd crawler-ui && VITE_API_BASE_URL= npm run build
	uv run crawlviz-api

lint: lint-backend lint-frontend

lint-backend:
	uv run ruff check .
	uv run ruff format --check .
	uv run lint-imports

lint-frontend:
	cd crawler-ui && npm run lint && npm run lint:css && npm run lint:html && npm run format:check

# Formats Python and the UI. A formatting-only commit goes in .git-blame-ignore-revs.
format:
	uv run ruff format .
	cd crawler-ui && npm run format

# Strict mypy (source, tests and tools) and tsc.
typecheck: typecheck-backend typecheck-frontend

typecheck-backend:
	uv run mypy

typecheck-frontend:
	cd crawler-ui && npm run typecheck

# No module may be exempt from mypy, and the ruff baseline may only shrink (tools/check_baselines.py).
check-baselines:
	uv run python tools/check_baselines.py

# Known-vulnerability scan of the locked Python and npm dependencies (what CI runs).
# torch is left out: the CPU build (2.x+cpu) is not on PyPI, so pip-audit cannot look it up.
audit:
	uv export --locked --extra dev --no-emit-project --no-emit-package torch --no-hashes -o .audit-requirements.txt
	uv run pip-audit --strict -r .audit-requirements.txt --no-deps --disable-pip; \
		status=$$?; rm -f .audit-requirements.txt; exit $$status
	cd crawler-ui && npm audit --audit-level=high

test: test-backend test-frontend

test-backend:
	uv run pytest -q

test-frontend:
	cd crawler-ui && npm run test

# test-backend in three parts that do not overlap: the everyday tests, the slow ones, the pins.
test-fast:
	uv run pytest -q -m "not slow and not pins"

test-slow:
	uv run pytest -q -m "slow and not pins"

test-pins:
	uv run pytest -q -m pins

# While you work: lint, types and fast tests for the uncommitted changes only.
quick:
	uv run python -m tools.check_changed --base HEAD --skip-pins

# Before review: the same for every file this branch changed, plus the pins and method guards
# when a method file changed (see tools/check_changed.py).
# BASE is the branch to compare with: `make check-changed BASE=phase-d-architecture`.
BASE ?= main
check-changed:
	uv run python -m tools.check_changed --base $(BASE)

# Everything for one side.
check-backend: lint-backend typecheck-backend check-baselines test-backend

check-frontend: lint-frontend typecheck-frontend test-frontend
	cd crawler-ui && npm run build

# Before a merge: both sides, everything CI runs.
check: check-backend check-frontend

clean:
	find . -type d -name __pycache__ -not -path "./crawler-ui/*" -exec rm -rf {} +
	rm -rf crawler-ui/dist

# Deletes recorded crawl runs, logs, debug dumps and saved semantic spaces. Past runs cannot
# be recovered, so it only runs as `make clean-runs YES=1`.
clean-runs:
	@test "$(YES)" = "1" || { echo "This deletes export/, logs/, debug/ and .space_store/. Run: make clean-runs YES=1"; exit 1; }
	rm -rf export/* logs/* debug/* .space_store/*
