"""A saved preset's name is checked as a whole, so a trailing newline does not slip through."""

import pytest
from fastapi import HTTPException

from crawlviz.api.config_presets import _check_preset_name

HTTP_UNPROCESSABLE = 422


@pytest.mark.parametrize("name", ["abc\n", "abc\r\n", "\nabc", "polite", "", "a" * 41, ".hidden"])
def test_a_name_that_is_not_plain_is_refused(name: str) -> None:
    with pytest.raises(HTTPException) as refusal:
        _check_preset_name(name)
    assert refusal.value.status_code == HTTP_UNPROCESSABLE


@pytest.mark.parametrize("name", ["abc", "My preset 2", "a.b-c_d", "a" * 40])
def test_a_plain_name_is_accepted(name: str) -> None:
    _check_preset_name(name)
