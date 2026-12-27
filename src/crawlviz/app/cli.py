"""`crawlviz-api`: serve the control API with uvicorn."""

import argparse

import uvicorn

from crawlviz.config import LISTEN_HOST

# Unless CRAWLVIZ_LISTEN_HOST says otherwise, the API listens on the loopback interface only.
DEFAULT_HOST = LISTEN_HOST or "127.0.0.1"
DEFAULT_PORT = 8000


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="crawlviz-api", description=__doc__)
    parser.add_argument("--host", default=DEFAULT_HOST, help="interface to listen on")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="port to listen on")
    parser.add_argument("--reload", action="store_true", help="restart when the code changes")
    args = parser.parse_args(argv)
    uvicorn.run("crawlviz.app:app", host=args.host, port=args.port, reload=args.reload)


if __name__ == "__main__":
    main()
