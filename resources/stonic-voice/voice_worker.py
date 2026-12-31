"""Standalone ONNX speaker embedding worker for Electron voice-id service."""
from __future__ import annotations

import base64
import json
import sys
from typing import Any

import numpy as np

from stonic_voice import voice_id


def tell(event: str, **fields: Any) -> None:
    sys.stdout.write(json.dumps({"event": event, **fields}) + "\n")
    sys.stdout.flush()


def main() -> int:
    model = voice_id.shared_model()
    if model is None:
        tell("error", code="model_missing", message="speaker.onnx or onnxruntime unavailable")
        return 1
    tell("ready", dim=voice_id.DIM)
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        cmd = str(req.get("cmd") or "")
        req_id = req.get("id")
        if cmd == "quit":
            break
        if cmd == "embed":
            try:
                pcm = base64.b64decode(str(req.get("pcm") or ""))
                rate = int(req.get("rate") or voice_id.RATE)
                samples = voice_id.to_samples(pcm, rate)
                rms = float(np.sqrt(np.mean(samples * samples))) if samples.size else 0.0
                if rms < 0.002 or samples.size < int(voice_id.RATE * 0.25):
                    tell("result", id=req_id, ok=True, accepted=False, reason="silence_or_short", level=rms)
                    continue
                vec = model.embed(samples)
                if vec is None:
                    tell("result", id=req_id, ok=True, accepted=False, reason="too_short", level=rms)
                    continue
                tell("result", id=req_id, ok=True, accepted=True, level=rms, vector=vec.tolist())
            except Exception as exc:  # noqa: BLE001
                tell("result", id=req_id, ok=False, error=str(exc))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
