"""Entry points: the FastAPI app and the console script that serves it."""

from .main import app, create_app

__all__ = ["app", "create_app"]
