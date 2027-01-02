"""Awaaz ki pehchan (speaker ID): PC par ONNX se, bina kisi server ya recording ke.

  - `SpeechDetector`: Pipecat ke saath aane wala `silero_vad.onnx` (baat vs khamoshi)
  - `SpeakerModel`:   `models/speaker.onnx` (80-bin mel log-fbank -> 256-dim unit vector)
  - `Splitter`:       live mic ke tukron ko bursts mein banta hai aur `check` events deta hai
  - `match`:          enrolled `Person` templates se cosine similarity score & margin check
  - `learn` / `blend`: sikhane wale 3-second tukron se mazboot awaz-card banana
"""

from __future__ import annotations

import importlib.util
import threading
from collections import deque
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np

RATE = 16000
DIM = 256
FRAME = 512
FRAME_SECS = FRAME / RATE
MODEL_FILE = Path(__file__).resolve().parent.parent / "models" / "speaker.onnx"

SAME = 0.45
MARGIN = 0.05
STRANGER = 0.3
STRANGER_AT = ((3.0, STRANGER), (2.0, 0.26), (1.2, 0.15))
SAME_GUEST = 0.5
MAYBE_GUEST = 0.35
MIN_SECS = 1.0
SCORE_SECS = 5.0


def detector_file() -> Path:
    """Pipecat package ke andar `silero_vad.onnx` ka raasta."""
    spec = importlib.util.find_spec("pipecat")
    if spec is None or not spec.submodule_search_locations:
        raise FileNotFoundError("silero_vad.onnx")
    return Path(next(iter(spec.submodule_search_locations))) / "audio" / "vad" / "data" / "silero_vad.onnx"


def available() -> bool:
    """Kya speaker model aur Silero VAD dono disk par mojood hain?"""
    try:
        return MODEL_FILE.is_file() and detector_file().is_file()
    except (OSError, ValueError, ImportError):
        return False


def _session(path: Path):
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def unit(vector: Sequence[float] | np.ndarray) -> np.ndarray:
    """Unit L2-normalized float32 vector."""
    arr = np.asarray(vector, np.float32).reshape(-1)
    return arr / (float(np.linalg.norm(arr)) + 1e-9)


def _mel_bank(bins: int = 80, nfft: int = 512, low: float = 20.0, high: float = 8000.0) -> np.ndarray:
    def mel(freq: float | np.ndarray) -> float | np.ndarray:
        return 1127.0 * np.log(1.0 + (freq / 700.0))

    edges = np.linspace(mel(low), mel(high), bins + 2)
    freqs = mel((np.arange(nfft // 2) * RATE) / nfft)
    bank = np.zeros((bins, (nfft // 2) + 1), np.float32)
    for i in range(bins):
        left, centre, right = edges[i : i + 3]
        bank[i, : nfft // 2] = np.maximum(
            0,
            np.minimum((freqs - left) / (centre - left), (right - freqs) / (right - centre)),
        )
    return bank


class SpeakerModel:
    """`speaker.onnx` ke zariye 256-dim voice embedding banana."""

    def __init__(self, path: Path = MODEL_FILE) -> None:
        self._session = _session(path)
        self._input = self._session.get_inputs()[0].name
        self._bank = _mel_bank().T
        self._window = np.hamming(400).astype(np.float32)
        # Pehli call par ONNX runtime garam karne ke liye chhota warmup.
        self.embed(np.random.default_rng(0).standard_normal(2 * RATE).astype(np.float32) * 0.01)

    def _features(self, audio: np.ndarray) -> np.ndarray:
        frames = np.lib.stride_tricks.sliding_window_view(audio * 32768.0, 400)[::160].astype(np.float32)
        frames = frames - frames.mean(1, keepdims=True)
        frames = np.concatenate([frames[:, :1] * 0.03, frames[:, 1:] - (0.97 * frames[:, :-1])], 1) * self._window
        power = np.abs(np.fft.rfft(frames, 512)) ** 2
        logs = np.log(np.maximum(power @ self._bank, 1.1920929e-07))
        return (logs - logs.mean(0)).astype(np.float32)

    def embed(self, audio: np.ndarray) -> np.ndarray:
        return unit(self._session.run(None, {self._input: self._features(audio)[None]})[0])


class SpeechDetector:
    """Pipecat ka bundled Silero VAD ONNX model: har 512-sample frame par speech probability."""

    def __init__(self, path: Path | None = None) -> None:
        self._session = _session(path or detector_file())
        self.reset()

    def reset(self) -> None:
        self._state = np.zeros((2, 1, 128), np.float32)
        self._context = np.zeros((1, 64), np.float32)

    def __call__(self, frame: np.ndarray) -> float:
        feed = np.concatenate([self._context, frame[None]], 1)
        out, self._state = self._session.run(
            None,
            {"input": feed, "state": self._state, "sr": np.array(RATE, np.int64)},
        )
        self._context = feed[:, -64:]
        return float(out[0, 0])


_shared: SpeakerModel | None = None
_shared_lock = threading.Lock()


def shared_model() -> SpeakerModel:
    """Session-wide shared SpeakerModel instance."""
    global _shared
    with _shared_lock:
        if _shared is None:
            _shared = SpeakerModel()
        return _shared


def to_samples(data: bytes, rate: int = RATE) -> np.ndarray:
    """PCM16 bytes ko float32 [-1, 1] mein aur zarurat par 16 kHz par resample."""
    samples = np.frombuffer(data[: (len(data) // 2) * 2], np.int16).astype(np.float32) / 32768.0
    if rate and rate != RATE and len(samples) > 1:
        wanted = max(1, round(len(samples) * RATE / rate))
        samples = np.interp(np.linspace(0, len(samples) - 1, wanted), np.arange(len(samples)), samples).astype(np.float32)
    return samples


START_FRAMES = 3
LEAD_FRAMES = 8
TAIL_FRAMES = 4
REST_FRAMES = 8
GAP_FRAMES = 20
CHECK_AT = (1.0, 1.6, 2.1, 3.0, 4.5)
CHECK_EVERY_SECS = 3.0
KEEP_FRAMES = int(SCORE_SECS / FRAME_SECS) + 1


class Burst:
    """Silero VAD se nikla hua ek lagatar bolne ka tukra."""

    __slots__ = (
        "start",
        "end",
        "voiced",
        "open",
        "vector",
        "vector_secs",
        "frames",
        "used",
        "_silent",
        "_checked",
    )

    def __init__(self, start: int, lead: Sequence[np.ndarray], hits: int) -> None:
        self.start = start
        self.end = start
        self.voiced = hits
        self.open = True
        self.vector: np.ndarray | None = None
        self.vector_secs = 0.0
        self.frames: deque[np.ndarray] = deque(lead, maxlen=KEEP_FRAMES)
        self.used: Any = None
        self._silent = 0
        self._checked = 0.0

    @property
    def secs(self) -> float:
        return self.voiced * FRAME_SECS


class Splitter:
    """Live mic audio ko speech bursts mein baant-ta hai aur `start` / `check` events deta hai."""

    def __init__(self, detector: Callable[[np.ndarray], float]) -> None:
        self._detect = detector
        self._rest = np.zeros(0, np.float32)
        self._lead: deque[np.ndarray] = deque(maxlen=LEAD_FRAMES)
        self._hits = 0
        self.position = 0
        self.burst: Burst | None = None
        self.level = 0.0

    def feed(self, samples: np.ndarray) -> list[tuple[str, Burst]]:
        self._rest = np.concatenate([self._rest, samples]) if len(self._rest) else samples
        events: list[tuple[str, Burst]] = []
        used = 0
        while len(self._rest) - used >= FRAME:
            frame = self._rest[used : used + FRAME]
            used += FRAME
            self.position += FRAME
            events.extend(self._frame(frame))
        self._rest = self._rest[used:].copy()
        return events

    def _frame(self, frame: np.ndarray) -> list[tuple[str, Burst]]:
        chance = self._detect(frame)
        self.level = max(self.level * 0.8, float(np.sqrt(np.mean(frame * frame))))
        burst = self.burst
        if burst is None:
            self._lead.append(frame)
            self._hits = self._hits + 1 if chance >= 0.5 else 0
            if self._hits >= START_FRAMES:
                self.burst = burst = Burst(self.position - len(self._lead) * FRAME, list(self._lead), self._hits)
                burst.end = self.position
                self._lead.clear()
                self._hits = 0
                return [("start", burst)]
            return []
        if chance >= 0.35:
            burst.voiced += 1
            burst._silent = 0
            burst.end = self.position
            burst.frames.append(frame)
            due = next((at for at in CHECK_AT if at > burst._checked), burst._checked + CHECK_EVERY_SECS)
            if burst.secs >= due:
                burst._checked = burst.secs
                return [("check", burst)]
            return []
        burst._silent += 1
        if burst._silent <= TAIL_FRAMES:
            burst.frames.append(frame)
        if burst._silent == REST_FRAMES and burst.secs - burst._checked >= 0.3:
            burst._checked = burst.secs
            return [("check", burst)]
        if burst._silent >= GAP_FRAMES:
            burst.open = False
            self.burst = None
        return []


@dataclass(frozen=True)
class Person:
    id: str
    name: str
    relation: str = ""
    owner: bool = False
    can_work: bool = False
    can_know: bool = False
    templates: tuple[np.ndarray, ...] = ()

    def score(self, vector: np.ndarray) -> float:
        return max((float(template @ vector) for template in self.templates), default=-1.0)


@dataclass(frozen=True)
class Match:
    kind: str
    person: Person | None = None
    score: float = -1.0
    second: float = -1.0


def match(vector: np.ndarray, secs: float, people: Sequence[Person]) -> Match:
    """Enrolled log mein se vector ka behtareen milan dhoondo."""
    ranked = sorted(((person.score(vector), index) for index, person in enumerate(people)), reverse=True)
    if not ranked:
        return Match("unsure")
    score, index = ranked[0]
    second = ranked[1][0] if len(ranked) > 1 else -1.0
    best = people[index]
    if score >= SAME:
        return Match("person" if (score - second) >= MARGIN else "unsure", best, score, second)
    low = next((limit for least, limit in STRANGER_AT if secs >= least), -1.0)
    if score < low:
        return Match("stranger", None, score, second)
    return Match("unsure", best, score, second)


STEADY = 0.5
KEEP_SHARE = 0.6
TEACH_PIECE_SECS = 3.0


@dataclass(frozen=True)
class Lesson:
    vector: np.ndarray
    steady: float
    kept: float

    @property
    def ok(self) -> bool:
        return self.steady >= STEADY and self.kept >= KEEP_SHARE


def learn(audio: np.ndarray, model: SpeakerModel) -> Lesson:
    """Lambi sikhayi hui awaaz ko 3-second ke tukron mein tor kar average embedding nikalo."""
    size = int(TEACH_PIECE_SECS * RATE)
    pieces = [audio[at : at + size] for at in range(0, max(1, len(audio) - size // 2), size)]
    return blend(np.stack([model.embed(piece) for piece in pieces if len(piece) >= RATE]))


def blend(vectors: np.ndarray) -> Lesson:
    """Tukron mein se ek-jaise tukre rakh kar un ka markazi unit vector banao."""
    near = vectors @ vectors.T
    middle = vectors[int(np.argmax(np.median(near, axis=1)))]
    kept = vectors[vectors @ middle >= SAME] if len(vectors) > 2 else vectors
    centre = unit(kept.mean(0))
    return Lesson(centre, float(np.median(kept @ centre)), len(kept) / len(vectors))
