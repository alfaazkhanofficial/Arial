"""Speaker / Voice ID verification using models/speaker.onnx."""
from __future__ import annotations

import threading
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

RATE = 16000
DIM = 256
FRAME = 512
HOP = 160
MEL_BINS = 80
MODEL_FILE = Path(__file__).resolve().parent.parent / "models" / "speaker.onnx"

SAME = 0.45
MARGIN = 0.05
STRANGER = 0.30
MIN_SECS = 0.5


def detector_file() -> Path:
    return MODEL_FILE


def available() -> bool:
    try:
        import onnxruntime  # noqa: F401
        return MODEL_FILE.is_file()
    except ImportError:
        return False


def unit(vec: np.ndarray) -> np.ndarray:
    arr = np.asarray(vec, dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(arr))
    if norm <= 1e-9:
        return np.zeros_like(arr)
    return arr / norm


def _mel_bank(bins: int = MEL_BINS, nfft: int = FRAME, low: float = 20.0, high: float = 8000.0) -> np.ndarray:
    def hz_to_mel(hz: float) -> float:
        return 2595.0 * float(np.log10(1.0 + hz / 700.0))

    def mel_to_hz(mel: float) -> float:
        return 700.0 * (10.0 ** (mel / 2595.0) - 1.0)

    mels = np.linspace(hz_to_mel(low), hz_to_mel(high), bins + 2)
    hz = np.array([mel_to_hz(m) for m in mels], dtype=np.float32)
    fft_bins = np.floor((nfft + 1) * hz / RATE).astype(int)
    fft_bins = np.clip(fft_bins, 0, nfft // 2)
    fb = np.zeros((bins, nfft // 2 + 1), dtype=np.float32)
    for m in range(1, bins + 1):
        f_left, f_center, f_right = fft_bins[m - 1], fft_bins[m], fft_bins[m + 1]
        if f_center > f_left:
            fb[m - 1, f_left:f_center] = (np.arange(f_left, f_center) - f_left) / (f_center - f_left)
        if f_right > f_center:
            fb[m - 1, f_center:f_right] = (f_right - np.arange(f_center, f_right)) / (f_right - f_center)
    return fb


_MEL_FB = _mel_bank()
_WINDOW = np.hanning(FRAME).astype(np.float32)


def _extract_fbank(samples: np.ndarray) -> np.ndarray | None:
    if samples.size < FRAME + HOP:
        return None
    # Pre-emphasis
    emphasized = np.empty_like(samples, dtype=np.float32)
    emphasized[0] = samples[0]
    emphasized[1:] = samples[1:] - 0.97 * samples[:-1]

    num_frames = 1 + (emphasized.size - FRAME) // HOP
    if num_frames < 4:
        return None
    idx = np.arange(FRAME)[None, :] + np.arange(num_frames)[:, None] * HOP
    frames = emphasized[idx] * _WINDOW[None, :]
    spec = np.fft.rfft(frames, n=FRAME, axis=1)
    power = (np.abs(spec) ** 2).astype(np.float32)
    mel = np.maximum(power @ _MEL_FB.T, 1e-10)
    log_mel = np.log(mel)
    # CMVN across utterance
    log_mel = log_mel - np.mean(log_mel, axis=0, keepdims=True)
    return log_mel[None, :, :].astype(np.float32)


class SpeakerModel:
    def __init__(self, path: Path = MODEL_FILE) -> None:
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        opts.inter_op_num_threads = 1
        self._session = ort.InferenceSession(str(path), sess_options=opts, providers=["CPUExecutionProvider"])
        self._input_name = self._session.get_inputs()[0].name
        self._output_name = self._session.get_outputs()[0].name

    def embed(self, samples: np.ndarray) -> np.ndarray | None:
        feats = _extract_fbank(samples)
        if feats is None:
            return None
        out = self._session.run([self._output_name], {self._input_name: feats})[0]
        return unit(out[0])


_shared: SpeakerModel | None = None
_shared_lock = threading.Lock()


def shared_model() -> SpeakerModel | None:
    global _shared
    if _shared is not None:
        return _shared
    with _shared_lock:
        if _shared is None and available():
            _shared = SpeakerModel(MODEL_FILE)
        return _shared


def to_samples(data: bytes, rate: int = RATE) -> np.ndarray:
    count = len(data) // 2
    if count <= 0:
        return np.zeros(0, dtype=np.float32)
    arr = np.frombuffer(data[: count * 2], dtype=np.int16).astype(np.float32) / 32768.0
    if rate != RATE and rate > 0 and arr.size > 1:
        target_len = max(1, int(round(arr.size * RATE / rate)))
        x_old = np.linspace(0.0, 1.0, arr.size, dtype=np.float32)
        x_new = np.linspace(0.0, 1.0, target_len, dtype=np.float32)
        arr = np.interp(x_new, x_old, arr).astype(np.float32)
    return arr


@dataclass(frozen=True)
class Person:
    id: str
    name: str
    vector: np.ndarray
    relation: str = "family"
    is_owner: bool = False
    can_work: bool = True
    can_know: bool = False


@dataclass(frozen=True)
class Match:
    person: Person | None
    score: float
    stranger: bool


def cosine_similarity(a: Sequence[float] | np.ndarray, b: Sequence[float] | np.ndarray) -> float:
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    if va.size == 0 or va.size != vb.size:
        return 0.0
    na = float(np.linalg.norm(va))
    nb = float(np.linalg.norm(vb))
    return float(np.dot(va, vb) / (na * nb)) if na > 0 and nb > 0 else 0.0


def match(vector: np.ndarray, secs: float, people: Sequence[Person]) -> Match:
    if not people or vector.size == 0 or secs < MIN_SECS:
        return Match(person=None, score=0.0, stranger=False)
    scored = sorted(((cosine_similarity(vector, p.vector), p) for p in people), key=lambda item: item[0], reverse=True)
    best_score, best_person = scored[0]
    second_score = scored[1][0] if len(scored) > 1 else -1.0
    if best_score >= SAME and (best_score - second_score >= MARGIN or len(scored) == 1):
        return Match(person=best_person, score=best_score, stranger=False)
    if best_score < STRANGER:
        return Match(person=None, score=best_score, stranger=True)
    return Match(person=None, score=best_score, stranger=False)


def blend(vectors: Sequence[np.ndarray]) -> np.ndarray | None:
    valid = [unit(v) for v in vectors if np.asarray(v).size == DIM]
    if not valid:
        return None
    return unit(np.mean(np.stack(valid, axis=0), axis=0))
