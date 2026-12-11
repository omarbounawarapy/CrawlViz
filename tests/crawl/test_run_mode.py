"""The run mode comes from one function, for the crawl start and for what the API reports."""

from crawlviz.crawl import RunModeInfo, resolve_run_mode


def test_offline_calls_nothing_and_names_no_provider() -> None:
    assert resolve_run_mode(offline=True, provider="groq", model="gpt-oss") == RunModeInfo(
        mode="offline", provider=None, model=None, calls_network=False
    )


def test_live_names_the_blueprints_provider_and_model() -> None:
    assert resolve_run_mode(offline=False, provider="groq", model="gpt-oss") == RunModeInfo(
        mode="live", provider="groq", model="gpt-oss", calls_network=True
    )


def test_live_without_a_blueprint_names_no_provider() -> None:
    info = resolve_run_mode(offline=False)
    assert (info.mode, info.provider, info.model) == ("live", None, None)
