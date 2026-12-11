"""FastAPI entry point for the CrawlViz control API.

Run from the repository root with:
    uvicorn main:app --reload

Running from the repo root is what makes the top-level packages
(config, core, events, ...) importable without a src layout or an
installed package.
"""

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from crawlviz.config import ALLOWED_HOSTS, CORS_ORIGIN_REGEX, CORS_ORIGINS
from crawlviz.shared import configure_logging
from crawlviz.shared import register_secrets
from crawlviz.api.config_support import request_validation_response
from crawlviz.api.request_guards import RequestGuardMiddleware
from crawlviz.api.session_token import SessionTokenMiddleware
from crawlviz.api.session_token import get_session_token
from crawlviz.api.session_token import router as session_router
from crawlviz.api.templates import router as templates_router
from crawlviz.api.run import router as run_router
from crawlviz.api.validation import router as validation_router
from crawlviz.api.config import router as config_router
from crawlviz.api.benchmark import router as benchmark_router
from crawlviz.api.health import router as health_router

# uvicorn has set up its own logging before it imports this module; this replaces it, so the
# server's lines and the crawl's lines share one format (CRAWLVIZ_LOG_FORMAT=text for people).
configure_logging()
register_secrets([get_session_token()])

app = FastAPI(title="CrawlViz Control API")
app.add_exception_handler(RequestValidationError, request_validation_response)

# The last middleware added is the outermost. The checks sit inside CORS so that a refusal
# still carries the CORS headers and the UI can show its message. Host, Origin and content
# type are checked before the token, so /session is never reachable from a rebound host.
app.add_middleware(SessionTokenMiddleware)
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

app.include_router(session_router)
app.include_router(health_router)
app.include_router(templates_router)
app.include_router(run_router)
app.include_router(validation_router)
app.include_router(config_router)
app.include_router(benchmark_router)
