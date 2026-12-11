"""Options shared by the whole suite.

``--update-pins`` is the only way to rewrite the golden files under
``tests/pins/golden/``. It lives here, not in ``tests/pins/conftest.py``,
because pytest reads an option only from conftest files it loads at start-up,
and it does not load a ``pins`` sub-directory when the run starts at ``tests``.
"""

from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from crawlviz.crawl import CrawlController


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption(
        "--update-pins",
        action="store_true",
        default=False,
        help="Rewrite the golden files of the behaviour pins instead of comparing with them.",
    )


@pytest.fixture
def update_pins(request: pytest.FixtureRequest) -> bool:
    """True when the run was started with ``--update-pins``."""
    return bool(request.config.getoption("--update-pins"))


@pytest.fixture
def crawl_controller(monkeypatch: pytest.MonkeyPatch) -> "CrawlController":
    """A fresh crawl controller installed as the app's one, so no test sees another's crawl.

    A test sets its ``task``, ``crawl``, ``last_outcome`` or ``stop_requested`` to stage a
    crawl state.
    """
    # Imported here, not at the top: most tests never load the API or the crawl package.
    from crawlviz.api import current_crawl  # noqa: PLC0415
    from crawlviz.crawl import CrawlController  # noqa: PLC0415

    controller = CrawlController()
    monkeypatch.setattr(current_crawl, "controller", controller)
    return controller
