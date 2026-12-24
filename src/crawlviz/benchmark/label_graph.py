"""Labels every page of a frozen graph 0/1/2 under the frozen rubric (benchmark/rubric.md).

Answers are cached (label_graph_cache.jsonl) and each label is appended to <graph>_labels.jsonl as it lands, so
a stopped run resumes where it left off. ``--merge`` writes the labels and the rubric hash
into the graph file.

    .venv/bin/python -m crawlviz.benchmark.label_graph --graph benchmark/data/ball.json
    .venv/bin/python -m crawlviz.benchmark.label_graph --graph benchmark/data/ball.json --merge
"""

import argparse
import asyncio
import hashlib
import json
from pathlib import Path

import aiohttp

from crawlviz.benchmark.graph import FrozenGraph, page_key
from crawlviz.benchmark.judge import judge
from crawlviz.benchmark.llm_cache import CHARS_PER_TOKEN, CachedLlm, retry_free_handler
from crawlviz.shared import configure_logging
from crawlviz.benchmark.label import BATCH, EXCERPT_CHARS, TOKENS_PER_MINUTE

RUBRIC = Path(__file__).with_name("rubric.md")
# Batches that fail in a row before the run stops. A provider's daily token cap
# answers 429 to everything, which the judge reports as NoUsableAnswerError;
# going on would only spend a few minutes per batch for nothing.
MAX_CONSECUTIVE_FAILURES = 3
FAILED_BATCH_WAIT_SECONDS = 60
# A batch that fails with one of these is skipped and left for a rerun: the judge got
# no usable answer, the provider refused or dropped the call, or the call timed out
# (aiohttp's total timeout raises a plain TimeoutError, not a ClientError).
BATCH_FAILURES = (RuntimeError, aiohttp.ClientError, TimeoutError)
# Estimated tokens a judge call spends besides its page rows: the rubric prompt
# (about 1100 at today's rubric) plus room for the answer.
JUDGE_CALL_OVERHEAD_TOKENS = 1400
SECONDS_PER_MINUTE = 60
CACHE = Path("benchmark/data/label_graph_cache.jsonl")


def failure_summary(error: BaseException) -> str:
    """The error class, plus the HTTP status of a provider response; never the error's text.

    This output becomes the benchmark job log the UI shows, and an aiohttp error's repr
    carries the request headers, provider API key included. No part of the text is kept,
    not even an allowlisted part: error text can carry keys, URLs or prompt text, and the
    class already names the cause.
    """
    if isinstance(error, aiohttp.ClientResponseError) and error.status:  # 0: no status known
        return f"{type(error).__name__} (HTTP {error.status})"
    return type(error).__name__


def rubric_sha() -> str:
    return hashlib.sha256(RUBRIC.read_bytes()).hexdigest()


def labels_path(graph_file: Path) -> Path:
    """Each graph has its own label log: <graph>_labels.jsonl next to it."""
    return graph_file.with_name(graph_file.stem + "_labels.jsonl")


def done(labels: Path) -> dict[str, int]:
    if not labels.exists():
        return {}
    return {
        page_key(d["page"]): d["label"] for d in map(json.loads, labels.read_text().splitlines())
    }


async def label(graph: FrozenGraph, keys: Path, labels: Path) -> None:
    handler = retry_free_handler(keys)
    llm = CachedLlm(handler, CACHE)
    try:
        await label_batches(graph, llm, labels)
    finally:
        await handler.close()


async def label_batches(graph: FrozenGraph, llm: CachedLlm, labels: Path) -> None:
    """Labels the pages not yet in the label log, one judge batch at a time."""
    got = done(labels)
    todo = [n for n in sorted(graph.pages) if n not in got]
    failures = 0
    for s in range(0, len(todo), BATCH):
        batch = todo[s : s + BATCH]
        rows = [
            {
                "id": n,
                "title": graph.pages[n]["title"],
                "excerpt": graph.pages[n]["text"][:EXCERPT_CHARS].replace("\n", " "),
            }
            for n in batch
        ]
        before = llm.misses
        try:
            result = await judge(llm, rows)
        except BATCH_FAILURES as error:
            failures += 1
            print(
                f"\nbatch at {batch[0]} failed: {failure_summary(error)}; "
                f"waiting {FAILED_BATCH_WAIT_SECONDS} s",
                flush=True,
            )
            if failures >= MAX_CONSECUTIVE_FAILURES:
                print(
                    f"\n{failures} batches in a row failed (likely the provider's daily token cap); "
                    "stopping. Rerun later: finished labels are kept.",
                    flush=True,
                )
                break
            await asyncio.sleep(FAILED_BATCH_WAIT_SECONDS)
            continue
        failures = 0
        with labels.open("a") as f:
            for n, v in result.items():
                f.write(json.dumps({"page": n, "label": v}, ensure_ascii=False) + "\n")
        if llm.misses > before:
            row_chars = sum(len(r["excerpt"]) + len(r["title"]) for r in rows)
            tokens = row_chars / CHARS_PER_TOKEN + JUDGE_CALL_OVERHEAD_TOKENS
            await asyncio.sleep(SECONDS_PER_MINUTE * tokens / TOKENS_PER_MINUTE)
        print(f"\r{len(got) + s + len(batch)}/{len(graph.pages)}", end="", flush=True)
    print()


def merge(graph: FrozenGraph, path: Path, labels: Path) -> None:
    got = done(labels)
    missing = [n for n in graph.pages if n not in got]
    if missing:
        raise SystemExit(f"{len(missing)} pages unlabelled; run without --merge first")
    for n in graph.pages:
        graph.pages[n]["label"] = got[n]
        # Kept for files and tools that predate grading: true only for a direct target.
        graph.pages[n]["relevant"] = got[n] == 2
    # Written through the graph, so page names stay in their canonical form.
    graph.save(path)
    data = json.loads(path.read_text())
    data["rubric_sha256"] = rubric_sha()
    data["rubric"] = RUBRIC.read_text()
    path.write_text(json.dumps(data, ensure_ascii=False))
    counts = {k: list(got.values()).count(k) for k in (0, 1, 2)}
    print("merged", counts, "rubric", rubric_sha()[:12])


def main() -> None:
    configure_logging()
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--graph", type=Path, required=True)
    ap.add_argument("--keys", type=Path, default=Path("keys.json"))
    ap.add_argument("--merge", action="store_true")
    args = ap.parse_args()
    graph = FrozenGraph.load(args.graph)
    if args.merge:
        merge(graph, args.graph, labels_path(args.graph))
    else:
        asyncio.run(label(graph, args.keys, labels_path(args.graph)))


if __name__ == "__main__":
    main()
