import asyncio
import hashlib
import json
import logging
import os
import time
from pathlib import Path
from typing import Self

from crawlviz.shared import atomic_open, file_lock, register_provider_keys

logger = logging.getLogger(__name__)

KEYS_FILE_MODE = 0o600
GROUP_AND_OTHER_BITS = 0o077


class KeyManager:
    """Rotates API keys per LLM provider, skipping keys still in cooldown.

    Keys are loaded from ``keys.json`` at the repo root (see
    ``keys.example.json`` for the expected shape). That file holds
    secrets and is gitignored -- it is never committed.

    Every key the store reads or is given is registered with
    ``crawlviz.shared.redaction`` before it can be used, so no log line shows it,
    whichever code holds the store.
    """

    def __init__(self, keys_file: Path, cooldown: float = 0) -> None:
        self.keys_file = keys_file
        self.registry: dict[str, list[str]] = self.load_keys()
        self.cooldown = cooldown
        self.indexes: dict[str, int] = dict.fromkeys(self.registry, 0)
        self.timestamps: dict[str, dict[str, float]] = {
            p: dict.fromkeys(keys, 0.0) for p, keys in self.registry.items()
        }
        self.lock = asyncio.Lock()

    @classmethod
    def load_or_create(cls, keys_file: Path, cooldown: float = 0) -> Self:
        """Open the store at ``keys_file``, creating it empty and owner-only if it is missing.

        This is the one place a keys file is created. It is created with mode 0600 in a
        single step, so it is never readable by other users, not even for a moment.
        """
        path = Path(keys_file)
        if not path.exists():
            try:
                with atomic_open(path, file_mode=KEYS_FILE_MODE) as handle:
                    handle.write(json.dumps({}))
            except OSError:
                logger.exception("Could not create the API keys file %s", keys_file)
                raise
        return cls(keys_file=keys_file, cooldown=cooldown)

    async def next_key(self, provider_name: str) -> str | None:
        """The next key of `provider_name`, or None if it has none.

        The keys take turns. A key used less than `cooldown` seconds ago is skipped; when all
        were, the call waits for the one that is free first, so the gap always holds.
        """
        async with self.lock:
            keys = self.registry.get(provider_name, [])
            if not keys:
                return None
            last_used = self.timestamps[provider_name]
            now = time.time()
            free_at_of = [max(last_used[key] + self.cooldown, now) for key in keys]
            turn = self.indexes[provider_name]
            in_turn = [*range(turn, len(keys)), *range(turn)]
            position: int = min(in_turn, key=lambda each: free_at_of[each])
            chosen, free_at = keys[position], free_at_of[position]
            last_used[chosen] = free_at  # taken from then on, so the next call plans around it
            self.indexes[provider_name] = (position + 1) % len(keys)
        if free_at > now:
            await asyncio.sleep(free_at - now)
        return chosen

    async def mark_invalid(self, provider_name: str, key: str | None) -> bool:
        """Drop a rejected (401/403) key from `provider_name`'s rotation.

        Returns True if another key remains to retry with. The last
        remaining key is never dropped, so a provider always keeps one.
        """
        async with self.lock:
            keys = self.registry.get(provider_name, [])
            if key not in keys or len(keys) <= 1:
                return False
            keys.remove(key)
            self.indexes[provider_name] %= len(keys)
            logger.warning(
                "Dropped rejected API key for '%s'; %d key(s) left",
                provider_name,
                len(keys),
            )
            return True

    @staticmethod
    def fingerprint(key: str) -> str:
        """Stable short id for a key that does not reveal it."""
        return hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]

    def snapshot(self) -> dict[str, list[dict[str, str | float | None]]]:
        """Masked view for the UI: ``{provider: [{id, last4, last_used}]}``.
        Full keys never leave this object."""
        out: dict[str, list[dict[str, str | float | None]]] = {}
        for provider, keys in self.registry.items():
            out[provider] = [
                {
                    "id": self.fingerprint(k),
                    "last4": k[-4:] if len(k) >= 8 else "****",
                    "last_used": self.timestamps.get(provider, {}).get(k) or None,
                }
                for k in keys
            ]
        return out

    def add_key(self, provider: str, key: str) -> str:
        """Add `key` to `provider` and persist; returns its id. Re-adding
        an existing key is a no-op."""
        key = key.strip()
        if not key:
            raise ValueError("key must not be empty")
        with file_lock(self.keys_file):
            self._refresh()
            keys = self.registry.setdefault(provider, [])
            self.indexes.setdefault(provider, 0)
            self.timestamps.setdefault(provider, {})
            if key not in keys:
                keys.append(key)
                self.timestamps[provider][key] = 0
                register_provider_keys(self.registry)
                self.save()
        return self.fingerprint(key)

    def remove_key(self, provider: str, key_id: str) -> bool:
        """Remove the key with id `key_id`; returns whether one was removed.
        Unlike mark_invalid this may remove a provider's last key."""
        with file_lock(self.keys_file):
            self._refresh()
            keys = self.registry.get(provider, [])
            match = next((k for k in keys if self.fingerprint(k) == key_id), None)
            if match is None:
                return False
            keys.remove(match)
            self.timestamps.get(provider, {}).pop(match, None)
            self.indexes[provider] = self.indexes.get(provider, 0) % len(keys) if keys else 0
            if not keys:
                del self.registry[provider]
                self.indexes.pop(provider, None)
                self.timestamps.pop(provider, None)
            self.save()
            return True

    def _refresh(self) -> None:
        """Pick up what another store saved, so writing this one back does not undo it."""
        if Path(self.keys_file).exists():
            self.reload()

    def reload(self) -> None:
        """Re-read ``keys_file`` into the running registry, keeping rotation
        position and cooldown timestamps of keys that are still present, so
        keys added or removed from the UI reach a crawl in progress. `load_keys`
        registers the keys it reads for log redaction."""
        fresh = self.load_keys()
        for provider in list(self.registry):
            if provider not in fresh:
                del self.registry[provider]
                self.indexes.pop(provider, None)
                self.timestamps.pop(provider, None)
        for provider, keys in fresh.items():
            self.registry[provider] = list(keys)
            stamps = self.timestamps.setdefault(provider, {})
            self.timestamps[provider] = {k: stamps.get(k, 0) for k in keys}
            self.indexes[provider] = self.indexes.get(provider, 0) % len(keys) if keys else 0

    def save(self) -> None:
        """Atomically write the registry back to ``keys_file`` (0600).

        The keys reach the disk in a temp file beside ``keys_file`` that then replaces it.
        Each save has a temp file of its own. If any step fails that file is deleted, so
        no copy of the keys is left behind, and ``keys_file`` keeps its old content.
        """
        path = Path(self.keys_file)
        try:
            with atomic_open(path, file_mode=KEYS_FILE_MODE) as handle:
                handle.write(json.dumps(self.registry, indent=2))
        except BaseException:
            logger.exception("Could not save API keys to %s; the file is unchanged", path)
            raise

    @staticmethod
    def _restrict_permissions(file_path: Path) -> None:
        """Make ``keys.json`` readable by its owner only, and say so when that changes it."""
        if os.name == "nt":
            return
        mode = file_path.stat().st_mode & 0o777
        if not mode & GROUP_AND_OTHER_BITS:
            return
        try:
            os.chmod(file_path, KEYS_FILE_MODE)
        except OSError:
            logger.exception(
                "API keys file %s has mode %o and could not be restricted; run chmod 600 on it",
                file_path,
                mode,
            )
            return
        logger.warning(
            "API keys file %s had mode %o, readable by other users; changed it to %o",
            file_path,
            mode,
            KEYS_FILE_MODE,
        )

    def load_keys(self) -> dict[str, list[str]]:
        """Read and validate ``keys.json``.

        Returns:
            The parsed ``{provider: [key, ...]}`` registry.

        Raises:
            FileNotFoundError: If ``keys.json`` does not exist at the repo root.
            ValueError: If the file's contents don't match the expected shape.
        """
        file_path = self.keys_file

        if not file_path.exists():
            raise FileNotFoundError(
                f"API keys file not found: {file_path!r}. Copy keys.example.json "
                "to keys.json and fill in your provider API keys."
            )

        self._restrict_permissions(Path(file_path))

        with open(file_path, encoding="utf-8") as f:
            data: object = json.load(f)

        if not isinstance(data, dict):
            raise ValueError("Invalid JSON format: root must be an object")

        for provider, keys in data.items():
            if not isinstance(keys, list):
                raise ValueError(f"Keys for '{provider}' must be a list")
            if not all(isinstance(k, str) for k in keys):
                raise ValueError(f"All keys for '{provider}' must be strings")

        register_provider_keys(data)
        logger.info("Loaded API keys for providers: %s", ", ".join(sorted(data.keys())))
        return data
