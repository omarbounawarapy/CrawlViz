"""The built UI, served by the API itself, so one process and one address are enough.

`make run` builds the UI into ``crawler-ui/dist`` for the API's own address and starts the API.
Without a build there is nothing to serve and the API answers its routes only, as with
`make dev`, where Vite serves the UI.

Only the files found at start-up are served, each under its own path. A browser asks for them
before the UI can hold a token, so these paths are open; they hold no data of the user's.
"""

import mimetypes
from collections.abc import Callable, Mapping
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse

INDEX_FILE = "index.html"
# Vite puts a hash of the content in the names under assets/, so such a file never changes.
HASHED_FILES_PREFIX = "/assets/"
CACHE_FOREVER = "public, max-age=31536000, immutable"
CACHE_ASK_AGAIN = "no-cache"

# Python before 3.13 does not know the type of the landing page's pictures.
mimetypes.add_type("image/webp", ".webp")


def find_ui_files(build_dir: Path) -> dict[str, Path]:
    """The build's files by the path each is served at; empty when there is no build."""
    if not (build_dir / INDEX_FILE).is_file():
        return {}
    files = {
        f"/{file.relative_to(build_dir).as_posix()}": file
        for file in sorted(build_dir.rglob("*"))
        if file.is_file()
    }
    files["/"] = files.pop(f"/{INDEX_FILE}")
    return files


def _reply_with(path: str, file: Path) -> Callable[[], FileResponse]:
    caching = CACHE_FOREVER if path.startswith(HASHED_FILES_PREFIX) else CACHE_ASK_AGAIN

    def send_file() -> FileResponse:
        return FileResponse(file, headers={"Cache-Control": caching})

    return send_file


def build_ui_router(files: Mapping[str, Path]) -> APIRouter:
    """One route per file. The routes stay out of the API's documentation."""
    router = APIRouter(include_in_schema=False)
    for path, file in files.items():
        router.add_api_route(path, _reply_with(path, file), methods=["GET"])
    return router
