"""Changing the settings of the running crawl, and keeping the change for later crawls."""

from http import HTTPStatus
from typing import Any

from pydantic import ValidationError

from crawlviz.api.config_support import validation_errors
from crawlviz.api.crawl_launcher import SettingsFileUnreadableError, SettingsInvalidError
from crawlviz.config import RuntimePaths
from crawlviz.config.settings_store import SettingsFileError, save_settings
from crawlviz.contracts import SettingChange
from crawlviz.crawl import CrawlController, LiveSettingsError
from crawlviz.shared import CrawlvizError, ErrorCode

NOT_SAVED_MESSAGE = "The running crawl has the change, but it could not be saved for later crawls: "


class SettingNotLiveError(CrawlvizError):
    """A setting that a running crawl cannot take."""

    code = ErrorCode.SETTING_NOT_LIVE
    http_status = HTTPStatus.UNPROCESSABLE_ENTITY


def _refusal(exc: ValidationError, prefix: str = "") -> SettingsInvalidError:
    """The first problem, with the setting it belongs to."""
    problem = validation_errors(exc)[0]
    return SettingsInvalidError(prefix + problem["message"], field=problem["path"])


async def change_running_crawl(
    controller: CrawlController,
    crawl_id: str,
    values: dict[str, Any],  # Any: a partial RuntimeConfig as JSON
) -> list[SettingChange]:
    """Apply `values` to the crawl `crawl_id` and return what changed.

    Raises:
        CrawlNotRunningError: If `crawl_id` is not the running crawl.
        SettingNotLiveError, SettingsInvalidError: If a value is refused; nothing changes.
    """
    crawl = controller.running_crawl(crawl_id)
    try:
        changes: list[SettingChange] = await crawl.change_settings(values)
    except LiveSettingsError as exc:
        raise SettingNotLiveError(str(exc)) from exc
    except ValidationError as exc:
        raise _refusal(exc) from exc
    return changes


def save_for_later_crawls(paths: RuntimePaths, values: dict[str, Any]) -> None:
    """Store `values`, which the running crawl has already taken."""
    try:
        save_settings(paths.settings_file, values)
    except SettingsFileError as exc:
        raise SettingsFileUnreadableError(NOT_SAVED_MESSAGE + str(exc)) from exc
    except ValidationError as exc:
        raise _refusal(exc, NOT_SAVED_MESSAGE) from exc
