"""Two key changes made from separately opened stores are both kept."""

import json
from pathlib import Path

from crawlviz.llm.key_manager import KeyManager

FIRST_KEY = "gsk_FirstFakeKeyForTests1234567890"
SECOND_KEY = "gsk_SecondFakeKeyForTests123456789"


def _stored(keys_file: Path) -> dict[str, list[str]]:
    registry: dict[str, list[str]] = json.loads(keys_file.read_text(encoding="utf-8"))
    return registry


def test_a_key_added_by_another_store_survives_an_add(tmp_path: Path) -> None:
    keys_file = tmp_path / "keys.json"
    one, two = KeyManager.load_or_create(keys_file), KeyManager.load_or_create(keys_file)
    one.add_key("groq", FIRST_KEY)
    two.add_key("groq", SECOND_KEY)
    assert _stored(keys_file) == {"groq": [FIRST_KEY, SECOND_KEY]}


def test_a_key_added_by_another_store_survives_a_removal(tmp_path: Path) -> None:
    keys_file = tmp_path / "keys.json"
    one = KeyManager.load_or_create(keys_file)
    first_id = one.add_key("groq", FIRST_KEY)
    two = KeyManager.load_or_create(keys_file)
    one.add_key("openai", SECOND_KEY)
    assert two.remove_key("groq", first_id)
    assert _stored(keys_file) == {"openai": [SECOND_KEY]}


def test_a_removed_key_does_not_come_back_with_the_next_add(tmp_path: Path) -> None:
    keys_file = tmp_path / "keys.json"
    one = KeyManager.load_or_create(keys_file)
    first_id = one.add_key("groq", FIRST_KEY)
    two = KeyManager.load_or_create(keys_file)
    one.remove_key("groq", first_id)
    two.add_key("groq", SECOND_KEY)
    assert _stored(keys_file) == {"groq": [SECOND_KEY]}
