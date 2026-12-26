"""FastAPI entry point for the CrawlViz control API.

Serve it with the console script (`uv run crawlviz-api`) or with
`uvicorn crawlviz.app:app --reload` from the repository root.
"""

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from crawlviz.api.benchmark import router as benchmark_router
from crawlviz.api.blueprints import router as blueprints_router
from crawlviz.api.built_ui import build_ui_router, find_ui_files
from crawlviz.api.config import router as config_router
from crawlviz.api.crawls import router as crawls_router
from crawlviz.api.datasets import router as datasets_router
from crawlviz.api.error_handlers import install_error_handlers
from crawlviz.api.extraction_proposal import router as proposal_router
from crawlviz.api.health import router as health_router
from crawlviz.api.llm_connection import router as llm_connection_router
from crawlviz.api.request_guards import RequestGuardMiddleware
from crawlviz.api.run import router as run_router
from crawlviz.api.runs import router as runs_router
from crawlviz.api.session_token import SessionTokenMiddleware, get_session_token
from crawlviz.api.session_token import router as session_router
from crawlviz.api.templates import router as templates_router
from crawlviz.api.ui_config import router as ui_config_router
from crawlviz.config import ALLOWED_HOSTS, CORS_ORIGIN_REGEX, CORS_ORIGINS, UI_BUILD_DIR
from crawlviz.shared import configure_logging, register_secrets

APP_TITLE = "CrawlViz Control API"


def create_app(ui_build_dir: Path = UI_BUILD_DIR) -> FastAPI:
    """Build the API app: logging, the session token's redaction, middleware and routers.

    It also serves the UI when ``ui_build_dir`` holds a build of it."""
    # uvicorn has set up its own logging before it imports this module; this replaces it, so
    # the server's lines and the crawl's lines share one format (CRAWLVIZ_LOG_FORMAT=text for
    # people).
    configure_logging()
    register_secrets([get_session_token()])

    app = FastAPI(title=APP_TITLE)
    install_error_handlers(app)

    # The last middleware added is the outermost. The checks sit inside CORS so that a refusal
    # still carries the CORS headers and the UI can show its message. Host, Origin and content
    # type are checked before the token, so /session is never reachable from a rebound host.
    ui_files = find_ui_files(ui_build_dir)
    app.add_middleware(SessionTokenMiddleware, open_paths=ui_files.keys())
    app.add_middleware(
        RequestGuardMiddleware,
        allowed_hosts=ALLOWED_HOSTS,
        allowed_origins=CORS_ORIGINS,
        allowed_origin_pattern=CORS_ORIGIN_REGEX,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_origin_regex=CORS_ORIGIN_REGEX,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    for router in (
        session_router,
        health_router,
        templates_router,
        blueprints_router,
        proposal_router,
        run_router,
        crawls_router,
        runs_router,
        datasets_router,
        ui_config_router,
        llm_connection_router,
        config_router,
        benchmark_router,
        build_ui_router(ui_files),
    ):
        app.include_router(router)
    return app


app = create_app()
