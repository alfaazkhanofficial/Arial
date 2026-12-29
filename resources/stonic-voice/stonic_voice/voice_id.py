"""Speaker / Voice ID verification helper for ARIAL stonic-voice."""
from __future__ import annotations

import math
import struct
from typing import Sequence


def extract_pcm_embedding(pcm_bytes: bytes, bands: int = 16) -> list[float] | None:
    """Compute a normalized spectral/energy voice embedding from 16-bit LE PCM."""
    count = len(pcm_bytes) // 2
    if count < bands * 4:
        return None
    samples = struct.unpack(f"<{count}h", pcm_bytes[: count * 2])
    seg_len = count // bands
    vec: list[float] = []
    total_rms = 0.0
    for b in range(bands):
        start = b * seg_len
        end = start + seg_len
        energy = 0.0
        zcr = 0
        prev = samples[start] / 32768.0
        for i in range(start, end):
            s = samples[i] / 32768.0
            energy += s * s
            if i > start and (prev >= 0) != (s >= 0):
                zcr += 1
            prev = s
        rms = math.sqrt(energy / seg_len)
        total_rms += rms
        vec.append(rms * 0.7 + (zcr / seg_len) * 0.3)

    if (total_rms / bands) < 0.002:
        return None
    norm = math.sqrt(sum(v * v for v in vec))
    return [v / norm for v in vec] if norm > 0 else None


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    """Return cosine similarity in [0, 1] between two equal-length embeddings."""
    if not a or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    denom = na * nb
    return dot / denom if denom > 0 else 0.0
