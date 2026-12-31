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
FRAME = 400
FFT_SIZE = 512
HOP = 160
MEL_BINS = 80
MODEL_FILE = Path(__file__).resolve().parent.parent / "models" / "speaker.onnx"
_EPS = float(np.finfo(np.float32).eps)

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


def _mel_bank(bins: int = MEL_BINS, nfft: int = FFT_SIZE, low: float = 20.0, high: float = 8000.0) -> np.ndarray:
    def hz_to_mel(hz: float) -> float:
        return 1127.0 * float(np.log(1.0 + hz / 700.0))

    def mel_to_hz(mel: float) -> float:
        return 700.0 * (np.exp(mel / 1127.0) - 1.0)

    low_mel = hz_to_mel(low)
    high_mel = hz_to_mel(high)
    fft_bin_width = RATE / nfft
    num_fft_bins = nfft // 2
    mel_delta = (high_mel - low_mel) / (bins + 1)
    freqs = np.arange(num_fft_bins + 1, dtype=np.float32) * fft_bin_width
    mels = 1127.0 * np.log(1.0 + freqs / 700.0)

    fb = np.zeros((bins, num_fft_bins + 1), dtype=np.float32)
    for m in range(bins):
        left_mel = low_mel + m * mel_delta
        center_mel = low_mel + (m + 1) * mel_delta
        right_mel = low_mel + (m + 2) * mel_delta
        up_slope = (mels - left_mel) / (center_mel - left_mel)
        down_slope = (right_mel - mels) / (right_mel - center_mel)
        fb[m] = np.maximum(0.0, np.minimum(up_slope, down_slope))
    return fb


_MEL_FB = _mel_bank()
# Kaldi/WeSpeaker uses the Povey window: hanning^0.85
_WINDOW = np.power(np.hanning(FRAME).astype(np.float32), 0.85)


def _extract_fbank(samples: np.ndarray) -> np.ndarray | None:
    if samples.size < FRAME + HOP:
        return None
    # Scale normalized [-1, 1] float samples to int16 range expected by Kaldi/WeSpeaker fbank
    wav = np.asarray(samples, dtype=np.float32)
    if float(np.max(np.abs(wav))) <= 2.0:
        wav = wav * 32768.0

    num_frames = 1 + (wav.size - FRAME) // HOP
    if num_frames < 4:
        return None
    idx = np.arange(FRAME)[None, :] + np.arange(num_frames)[:, None] * HOP
    frames = wav[idx].copy()
    # Kaldi: remove DC offset per frame before pre-emphasis
    frames -= np.mean(frames, axis=1, keepdims=True)
    # Pre-emphasis per frame
    frames[:, 1:] = frames[:, 1:] - 0.97 * frames[:, :-1]
    frames[:, 0] = frames[:, 0] * (1.0 - 0.97)
    frames *= _WINDOW[None, :]
    spec = np.fft.rfft(frames, n=FFT_SIZE, axis=1)
    power = (np.abs(spec) ** 2).astype(np.float32)
    mel = np.maximum(power @ _MEL_FB.T, _EPS)
    log_mel = np.log(mel)
    # CMN across utterance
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
