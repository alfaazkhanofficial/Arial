"""Hold / pause state manager for stonic_voice."""
from __future__ import annotations

import threading
import time


class HoldController:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._held = False
        self._reason = ""
        self._since = 0.0

    def set_hold(self, held: bool, reason: str = "") -> dict:
        with self._lock:
            self._held = bool(held)
            self._reason = str(reason or "") if self._held else ""
            self._since = time.time() if self._held else 0.0
            return self.status()

    def is_held(self) -> bool:
        with self._lock:
            return self._held

    def status(self) -> dict:
        with self._lock:
            return {"held": self._held, "reason": self._reason, "since": self._since}
