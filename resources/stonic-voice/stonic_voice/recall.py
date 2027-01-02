"""Live conversation chat-index recall bridge (Stonic parity)."""
from __future__ import annotations

import asyncio
import time
import uuid
from typing import Any

from loguru import logger

from stonic_voice import host

WAIT_SECS = 3.0
MIN_CHARS = 12
MAX_TEXT_CHARS = 500
MAX_NOTE_CHARS = 2500
MAX_MISSES = 2
PAUSE_SECS = 600.0

_waiting: dict[str, asyncio.Future[str | None]] = {}
_on = False
_misses = 0
_paused_until = 0.0


def configure(on: bool) -> None:
    global _on, _misses, _paused_until
    _on = bool(on)
    _misses = 0
    _paused_until = 0.0


def worth_asking(text: str) -> bool:
    if not _on:
        return False
    cleaned = str(text or "").strip()
    if len(cleaned) < MIN_CHARS:
        return False
    return time.monotonic() >= _paused_until


async def ask(text: str) -> str | None:
    global _misses, _paused_until
    said = " ".join(str(text or "").split())[:MAX_TEXT_CHARS]
    if not said:
        return None
    call_id = uuid.uuid4().hex
    future = asyncio.get_running_loop().create_future()
    _waiting[call_id] = future
    host.emit("recall", id=call_id, text=said)
    started = time.monotonic()
    try:
        note = await asyncio.wait_for(future, timeout=WAIT_SECS)
    except asyncio.TimeoutError:
        _misses += 1
        if _misses >= MAX_MISSES:
            _misses = 0
            _paused_until = time.monotonic() + PAUSE_SECS
            logger.info(f"Recall: app ne {MAX_MISSES} dafa jawab nahi diya — {PAUSE_SECS:.0f} s tak poochhna band")
        return None
    finally:
        _waiting.pop(call_id, None)
    _misses = 0
    took_ms = round((time.monotonic() - started) * 1000)
    logger.debug(f"Recall: {took_ms} ms mein — {'note' if note else 'kuch nahi'}")
    return note


def resolve(payload: Any) -> bool:
    global _paused_until
    if not isinstance(payload, dict):
        return False
    future = _waiting.get(str(payload.get("id") or ""))
    if future is None or future.done():
        return False
    if payload.get("off") is True:
        _paused_until = time.monotonic() + PAUSE_SECS
        logger.debug(f"Recall: is account par band hai — {PAUSE_SECS:.0f} s tak poochhna band")
    raw = payload.get("note")
    note = raw.strip()[:MAX_NOTE_CHARS] if isinstance(raw, str) and raw.strip() else None
    future.set_result(note)
    return True
