"""Speaker identification & permission enforcement for live voice sessions."""
from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import Any

import numpy as np
from loguru import logger

from stonic_voice import voice_id


@dataclass(frozen=True)
class Speaker:
    name: str
    relation: str = "owner"
    is_owner: bool = True
    is_stranger: bool = False
    can_work: bool = True
    can_know: bool = True
    score: float = 1.0


class People:
    """Tracks enrolled speakers and filters live microphone turns."""

    def __init__(self, payload: dict[str, Any] | None = None) -> None:
        self._lock = threading.Lock()
        self._pcm = bytearray()
        self.enabled: bool = False
        self.unknown: str = "talk"
        self.people: list[voice_id.Person] = []
        self.update(payload or {})

    def update(self, payload: dict[str, Any] | None) -> None:
        data = payload if isinstance(payload, dict) else {}
        enabled = bool(data.get("on") or data.get("enabled"))
        unknown = "ignore" if str(data.get("unknown") or "").lower() == "ignore" else "talk"
        enrolled: list[voice_id.Person] = []

        owner = data.get("owner")
        if isinstance(owner, dict):
            vec = owner.get("embedding") or owner.get("vector")
            if isinstance(vec, list) and len(vec) == voice_id.DIM:
                enrolled.append(
                    voice_id.Person(
                        id="owner",
                        name=str(owner.get("name") or owner.get("label") or "Owner"),
                        vector=voice_id.unit(np.asarray(vec, dtype=np.float32)),
                        relation="owner",
                        is_owner=True,
                        can_work=True,
                        can_know=True,
                    )
                )

        for item in data.get("people") or []:
            if not isinstance(item, dict):
                continue
            vec = item.get("embedding") or item.get("vector")
            if not isinstance(vec, list) or len(vec) != voice_id.DIM:
                continue
            enrolled.append(
                voice_id.Person(
                    id=str(item.get("id") or ""),
                    name=str(item.get("name") or "Guest"),
                    vector=voice_id.unit(np.asarray(vec, dtype=np.float32)),
                    relation=str(item.get("relation") or "family"),
                    is_owner=False,
                    can_work=bool(item.get("canWork", True)),
                    can_know=bool(item.get("canKnow", False)),
                )
            )

        with self._lock:
            self.enabled = enabled and len(enrolled) > 0
            self.unknown = unknown
            self.people = enrolled
        if self.enabled:
            logger.info(f"People: active ({len(enrolled)} enrolled, unknown={self.unknown})")

    @property
    def ignores_unknown(self) -> bool:
        return self.enabled and self.unknown == "ignore"

    def clear_turn(self) -> None:
        with self._lock:
            self._pcm.clear()

    def start_turn(self, keep_secs: float = 0.5) -> None:
        """Trim stale noise/prior-speaker audio while preserving speech onset."""
        keep_bytes = max(0, int(voice_id.RATE * 2 * keep_secs))
        with self._lock:
            if len(self._pcm) > keep_bytes:
                del self._pcm[: len(self._pcm) - keep_bytes]

    def feed_pcm(self, pcm_bytes: bytes, sample_rate: int = voice_id.RATE) -> None:
        if not self.enabled or not pcm_bytes:
            return
        if sample_rate != voice_id.RATE:
            samples = voice_id.to_samples(pcm_bytes, sample_rate)
            pcm_bytes = (np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16).tobytes()
        max_bytes = voice_id.RATE * 2 * 10  # keep last 10s of turn audio
        with self._lock:
            self._pcm.extend(pcm_bytes)
            if len(self._pcm) > max_bytes:
                del self._pcm[: len(self._pcm) - max_bytes]

    def settle(self) -> Speaker | None:
        with self._lock:
            if not self.enabled or not self.people:
                self._pcm.clear()
                return None
            raw = bytes(self._pcm)
            self._pcm.clear()

        secs = len(raw) / (voice_id.RATE * 2)
        if secs < voice_id.MIN_SECS:
            return None
        model = voice_id.shared_model()
        if model is None:
            return None
        samples = voice_id.to_samples(raw, voice_id.RATE)
        vec = model.embed(samples)
        if vec is None:
            return None

        res = voice_id.match(vec, secs, self.people)
        if res.person is not None:
            p = res.person
            logger.info(f"People: recognized {p.name} ({p.relation}, score={res.score:.3f})")
            return Speaker(
                name=p.name,
                relation=p.relation,
                is_owner=p.is_owner,
                is_stranger=False,
                can_work=p.can_work,
                can_know=p.can_know,
                score=res.score,
            )
        if res.stranger:
            logger.info(f"People: unknown speaker (score={res.score:.3f}, policy={self.unknown})")
            return Speaker(
                name="Unknown speaker",
                relation="stranger",
                is_owner=False,
                is_stranger=True,
                can_work=False,
                can_know=False,
                score=res.score,
            )
        if self.ignores_unknown:
            logger.info(f"People: unverified speaker in gray zone (score={res.score:.3f}, policy=ignore)")
            return Speaker(
                name="Unknown speaker",
                relation="stranger",
                is_owner=False,
                is_stranger=True,
                can_work=False,
                can_know=False,
                score=res.score,
            )
        return None
