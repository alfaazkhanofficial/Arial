"""Background soul-think reflection state for stonic_voice."""
from __future__ import annotations

import threading


class SoulThinker:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._running = False
        self._last_thought = ""

    def start(self, topic: str = "") -> dict:
        with self._lock:
            self._running = True
            self._last_thought = str(topic or "").strip()
            return {"ok": True, "running": True, "topic": self._last_thought}

    def stop(self) -> dict:
        with self._lock:
            self._running = False
            return {"ok": True, "running": False}

    def status(self) -> dict:
        with self._lock:
            return {"running": self._running, "topic": self._last_thought}
