"""Voice ID worker: app sikhane ke waqt mic ki awaaz yahan bhejti hai aur ye
Silero VAD + SpeakerModel (`models/speaker.onnx`) se 256-dim template banata hai.

Stdio JSON lines protocol:
  <- {"do": "teach", "id": "<key>", "secs": 12}
  <- {"do": "audio", "pcm": "<base64>", "rate": 16000}
  <- {"do": "cancel"}
  <- {"do": "embed", "id": "<req>", "pcm": "<base64>", "rate": 16000}
  -> {"event": "ready"}
  -> {"event": "progress", "id": "...", "secs": 1.2, "need": 12.0, "level": 0.1, "speaking": true}
  -> {"event": "done", "id": "...", "ok": true, "template": [...]} | {"event": "done", "id": "...", "ok": false, "why": "mixed"}
"""

from __future__ import annotations

import base64
import binascii
import json
import sys
from typing import Any

import numpy as np

from stonic_voice import voice_id

TEACH_SECS = 12.0
MIN_TEACH_SECS, MAX_TEACH_SECS = 6.0, 30.0
ENOUGH_SECS = 8.0
DONE_PAUSE_FRAMES = round(1.0 / voice_id.FRAME_SECS)
MAX_LINE_CHARS = 400_000
PROGRESS_EVERY = int(0.1 * voice_id.RATE)
NOISE_SECS = 0.3


def tell(event: str, **fields: Any) -> None:
    sys.stdout.write(json.dumps({"event": event, **fields}) + "\n")
    sys.stdout.flush()


class Teacher:
    """User ki sikhane wali awaaz Silero VAD se chhan kar jama karta hai."""

    def __init__(self, model: voice_id.SpeakerModel, lesson_id: str, secs: float) -> None:
        self._model = model
        self.id = lesson_id
        self._need = min(MAX_TEACH_SECS, max(MIN_TEACH_SECS, secs))
        self._enough = min(self._need, ENOUGH_SECS)
        self._detector = voice_id.SpeechDetector()
        self._rest = np.zeros(0, np.float32)
        self._kept: list[np.ndarray] = []
        self._piece: list[np.ndarray] = []
        self._voiced = 0
        self._silent = 0
        self._quiet = 0
        self._total = 0
        self._since = 0
        self._level = 0.0

    @property
    def secs(self) -> float:
        running = self._voiced if (self._voiced * voice_id.FRAME_SECS >= NOISE_SECS) else 0
        return (self._total + running) * voice_id.FRAME_SECS

    def feed(self, samples: np.ndarray) -> bool:
        self._rest = np.concatenate([self._rest, samples])
        while len(self._rest) >= voice_id.FRAME:
            frame, self._rest = self._rest[: voice_id.FRAME], self._rest[voice_id.FRAME :]
            self._frame(frame)
            if self.secs >= self._need or (self._quiet >= DONE_PAUSE_FRAMES and self.secs >= self._enough):
                self._close()
                return True
        return False

    def _frame(self, frame: np.ndarray) -> None:
        chance = self._detector(frame)
        self._level = max(self._level, float(np.sqrt(np.mean(frame * frame))))
        if chance >= (0.35 if self._piece else 0.5):
            self._piece.append(frame)
            self._voiced += 1
            self._silent = 0
            self._quiet = 0
        else:
            self._quiet += 1
            if self._piece:
                self._silent += 1
                if self._silent <= voice_id.TAIL_FRAMES:
                    self._piece.append(frame)
                if self._silent >= voice_id.GAP_FRAMES:
                    self._close()
        self._since += len(frame)
        if self._since >= PROGRESS_EVERY:
            self._since = 0
            tell(
                "progress",
                id=self.id,
                secs=round(min(self.secs, self._need), 1),
                need=self._need,
                level=round(self._level, 4),
                speaking=bool(self._piece) and self._silent < 6,
            )
            self._level = 0.0

    def _close(self) -> None:
        if self._voiced * voice_id.FRAME_SECS >= NOISE_SECS:
            self._kept.append(np.concatenate(self._piece))
            self._total += self._voiced
        self._piece = []
        self._voiced = 0
        self._silent = 0

    def finish(self) -> None:
        if not self._kept:
            tell("done", id=self.id, ok=False, why="mixed")
            return
        lesson = voice_id.learn(np.concatenate(self._kept), self._model)
        if not lesson.ok:
            tell("done", id=self.id, ok=False, why="mixed")
            return
        tell("done", id=self.id, ok=True, template=[round(float(value), 6) for value in lesson.vector])


def main() -> int:
    for stream in (sys.stdin, sys.stdout):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        model = voice_id.SpeakerModel()
        voice_id.SpeechDetector()
    except Exception as error:
        tell("fatal", detail=f"{type(error).__name__}: {str(error)[:200]}")
        return 1

    tell("ready")
    teacher: Teacher | None = None
    for line in sys.stdin:
        if len(line) > MAX_LINE_CHARS:
            continue
        try:
            order = json.loads(line)
            kind = order.get("do")
        except (ValueError, AttributeError):
            continue
        if kind == "teach":
            teacher = Teacher(model, str(order.get("id") or "")[:60], float(order.get("secs") or TEACH_SECS))
        elif kind == "cancel":
            teacher = None
        elif kind == "audio" and teacher is not None:
            try:
                samples = voice_id.to_samples(
                    base64.b64decode(str(order.get("pcm") or ""), validate=True),
                    int(order.get("rate") or voice_id.RATE),
                )
            except (binascii.Error, ValueError):
                continue
            if teacher.feed(samples):
                done, teacher = teacher, None
                done.finish()
        elif kind == "embed":
            req_id = str(order.get("id") or "")[:60]
            try:
                samples = voice_id.to_samples(
                    base64.b64decode(str(order.get("pcm") or ""), validate=True),
                    int(order.get("rate") or voice_id.RATE),
                )
            except (binascii.Error, ValueError):
                tell("embed", id=req_id, ok=False, reason="bad_audio")
                continue
            detector = voice_id.SpeechDetector()
            splitter = voice_id.Splitter(detector)
            splitter.feed(samples)
            voiced = [
                np.concatenate(list(b.frames))
                for b in ([splitter.burst] if splitter.burst else [])
                if len(b.frames) > 0
            ]
            clip = np.concatenate(voiced) if voiced else samples
            secs = len(clip) / voice_id.RATE
            if secs < voice_id.MIN_SECS:
                tell("embed", id=req_id, ok=False, reason="too_short", secs=round(secs, 2))
                continue
            vec = model.embed(clip)
            tell("embed", id=req_id, ok=True, secs=round(secs, 2), vector=[round(float(v), 6) for v in vec])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
