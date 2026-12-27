"""The LLM is asked until the space has learned enough, and never after."""

from typing import cast

import pytest

from crawlviz.benchmark.switch_off import SwitchOff
from crawlviz.nlp import NLPService


class GrowingSpace:
    def __init__(self, size: int) -> None:
        self.size = size

    def space_size(self) -> int:
        return self.size


def _watching(learned: int, start_size: int) -> tuple[SwitchOff, GrowingSpace]:
    space, budget = GrowingSpace(start_size), SwitchOff(learned)
    budget.watch(cast(NLPService, space))
    return budget, space


@pytest.mark.parametrize("start_size", [1, 21])
def test_what_the_space_started_with_does_not_count(start_size: int) -> None:
    budget, space = _watching(10, start_size)
    assert budget.take(3) == 3
    space.size += 9
    assert budget.take(3) == 3
    space.size += 5  # it grows by several entries at once
    assert budget.take(3) == 0
    assert budget.take(1) == 0
    assert (budget.used, budget.refused, budget.exhausted) == (6, 4, True)


def test_with_nothing_to_learn_it_never_asks() -> None:
    budget, _ = _watching(0, 21)
    assert budget.take(1) == 0


def test_it_must_know_the_space_before_it_is_asked() -> None:
    with pytest.raises(RuntimeError, match="watch"):
        SwitchOff(5).take(1)
    with pytest.raises(ValueError, match="negative"):
        SwitchOff(-1)
