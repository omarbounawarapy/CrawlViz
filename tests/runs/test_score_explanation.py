"""Why a page got its score, read back from the files of a real offline crawl."""

import asyncio
import json
from pathlib import Path

import pytest

from crawlviz.config import RuntimePaths
from crawlviz.config.runtime_config import default_runtime_config
from crawlviz.crawl import Crawler
from crawlviz.llm import LLM_CALLS_FILE_NAME, LlmContext, PromptBuilder, full_candidate_urls
from crawlviz.offline import build_offline_session
from crawlviz.runs import PageNotFoundError, RunStore, RunUnreadableError
from crawlviz.shared import Link

RUN_ID = "demo-1"
PAGE_LIMIT = 6


@pytest.fixture(scope="module")
def store(tmp_path_factory: pytest.TempPathFactory) -> RunStore:
    """The runs of one short offline crawl, recorded the way the app records it."""
    root = tmp_path_factory.mktemp("explained")
    # Without its own folder the crawl reads, and this test would rewrite, the repo's templates.
    paths = RuntimePaths.under(root, templates_dir=root / "templates")
    templates = Path(__file__).parents[2] / "templates"
    blueprint = json.loads((templates / "offline_demo.json").read_text())
    blueprint["stop_conditions"]["max_nodes"] = PAGE_LIMIT
    paths.templates_dir.mkdir()
    (paths.templates_dir / "offline_demo.json").write_text(json.dumps(blueprint))
    config = default_runtime_config().model_copy(deep=True)
    config.observability.ui_port = 0
    session = build_offline_session(config, "offline_demo.json", run_dir=paths.export_dir / RUN_ID)
    crawler = Crawler(
        "offline_demo.json",
        config=session.config,
        paths=paths,
        seed=1,
        llm=session.llm,
        fetcher=session.fetcher,
        crawl_id=RUN_ID,
        run_mode="offline",
    )
    asyncio.run(asyncio.wait_for(crawler.start(), 60))
    return RunStore(paths.export_dir)


def _details(store: RunStore) -> dict[str, dict[str, object]]:
    lines = b"".join(store.stream_events(RUN_ID)).splitlines()
    messages = [json.loads(line) for line in lines]
    return {m["node_id"]: m for m in messages if m["type"] == "NODE_SCORED_DETAIL"}


def test_a_page_the_llm_scored_comes_with_the_prompt_and_reply(store: RunStore) -> None:
    details = _details(store)
    scored = [node_id for node_id, detail in details.items() if detail["llm_score"] is not None]
    assert scored
    for node_id in scored:
        explanation = store.explain_score(RUN_ID, node_id)
        assert explanation.step == "sent_to_llm"
        assert explanation.nlp_signals == details[node_id]["nlp_breakdown"]
        call = explanation.llm_call
        assert call is not None
        # The blueprint names a provider, but an offline crawl never asks it.
        assert (call.provider, call.model) == ("offline", "scripted answers")
        scores = [entry["score"] for entry in json.loads(call.raw_reply or "")["results"]]
        assert explanation.llm_score in scores


def test_a_page_followed_without_the_llm_has_no_call(store: RunStore) -> None:
    details = _details(store)
    trusted = [node_id for node_id, detail in details.items() if detail["llm_score"] is None]
    assert trusted
    explanation = store.explain_score(RUN_ID, trusted[0])
    assert (explanation.step, explanation.llm_call) == ("trusted_without_llm", None)
    assert explanation.cascade is not None
    assert explanation.cascade.high_percentile == 75


def test_the_seed_page_was_not_scored(store: RunStore) -> None:
    explanation = store.explain_score(RUN_ID, "0")
    assert (explanation.step, explanation.parent_id, explanation.nlp_score) == ("seed", None, None)


def test_a_page_the_run_does_not_have_is_an_error(store: RunStore) -> None:
    with pytest.raises(PageNotFoundError):
        store.explain_score(RUN_ID, "no-such-page")


def test_a_run_without_prompts_or_settings_is_explained_as_far_as_it_goes(tmp_path: Path) -> None:
    run_dir = tmp_path / "old"
    run_dir.mkdir()
    node = {"node_id": "7", "url": "https://x.org/a", "parent_id": "1"}
    events = [
        {"type": "NODE_ADDED", "node": node},
        {"type": "NODE_SCORED_DETAIL", "node_id": "7", "nlp_score": 0.4, "llm_score": None},
    ]
    (run_dir / "events.jsonl").write_text("".join(json.dumps(m) + "\n" for m in events))
    (run_dir / LLM_CALLS_FILE_NAME).write_text('{"node_id":"1", half a li')

    explanation = RunStore(tmp_path).explain_score("old", "7")

    assert explanation.step == "llm_gave_no_score"
    assert (explanation.nlp_score, explanation.cascade, explanation.llm_call) == (0.4, None, None)


def test_a_run_with_no_events_cannot_be_explained(tmp_path: Path) -> None:
    (tmp_path / "silent").mkdir()
    with pytest.raises(RunUnreadableError):
        RunStore(tmp_path).explain_score("silent", "1")


def test_the_links_of_a_prompt_are_read_back_whole() -> None:
    urls = ["https://x.org/wiki/a", "https://x.org/wiki/b"]
    links = [Link(url=url, anchor="url_prefix: https://evil.org/", context="") for url in urls]
    prompt = PromptBuilder("topic", "TOPICAL").build_prompt(links, "https://x.org/wiki/")
    assert full_candidate_urls(prompt) == urls
    assert full_candidate_urls(LlmContext("t", "m", "describe the topic").get_prompt()) == []
