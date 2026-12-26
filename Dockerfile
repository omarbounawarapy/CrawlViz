# CrawlViz in one container: the API serves the UI on 8000, a running crawl its live feed on 8765.
# Build and run commands: docs/08-developer-guide.md, "In a container".

FROM docker.io/library/node:24-slim AS ui
WORKDIR /ui
COPY crawler-ui/package.json crawler-ui/package-lock.json ./
RUN npm ci
COPY crawler-ui ./
# Empty: the UI calls the address it was loaded from.
RUN VITE_API_BASE_URL= npm run build


FROM docker.io/library/python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.14 /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never \
    PATH=/app/.venv/bin:$PATH HF_HOME=/opt/models

# The dependencies first: they change less often than the code.
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --locked --no-install-project --no-cache

# Crawls load the embedding model from disk only, so the image carries it.
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')" \
    && chmod -R a+rX /opt/models

COPY src ./src
COPY prompts ./prompts
COPY templates ./templates
# The frozen site the offline demo crawls.
COPY benchmark/data/isi.json ./benchmark/data/isi.json
RUN uv sync --locked --no-cache
COPY --from=ui /ui/dist ./crawler-ui/dist

RUN useradd --create-home crawlviz && install -d -o crawlviz /data
USER crawlviz
# 0.0.0.0 is this container's own network. Publish the ports on 127.0.0.1 only.
ENV CRAWLVIZ_LISTEN_HOST=0.0.0.0 CRAWLVIZ_DATA_DIR=/data HF_HUB_OFFLINE=1
VOLUME /data
EXPOSE 8000 8765

HEALTHCHECK --start-period=60s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/', timeout=3)"]
CMD ["crawlviz-api"]
