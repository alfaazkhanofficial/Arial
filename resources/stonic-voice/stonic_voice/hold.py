"""Thehrao (`SpeechHold`): user ki chhoti aawaz / khansi par awaaz ko lamha bhar thamna,
aur agar sirf haami ya shor nikle to wahin se qudrati tareeqe se jaari rakhna.

  - `SpeechHold`: playback ko pause/resume karta hai (fade-out/fade-in ke saath),
    segments ginta hai aur `stonic-spoken` events app ko bhejta hai.
  - `HoldTransport` / `HoldOutputTransport`: SmallWebRTC output ke upar pause gate.
  - `HoldTurnStartStrategy`: VAD + Google interim/final par faisla — asli baat par
    `cut`, sunne ke ishare / shor par `resume`, kisi aur ki awaaz par `aside`.
"""

from __future__ import annotations

import asyncio
import re
import time
from collections import deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import numpy as np
from loguru import logger
from pipecat.frames.frames import (
    AggregatedTextFrame,
    CancelFrame,
    EndFrame,
    Frame,
    InterimTranscriptionFrame,
    InterruptionFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    OutputAudioRawFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
    TTSTextFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.processors.frame_processor import FrameDirection
from pipecat.transports.smallwebrtc.transport import SmallWebRTCOutputTransport, SmallWebRTCTransport
from pipecat.turns.types import ProcessFrameResult
from pipecat.turns.user_start import BaseUserTurnStartStrategy

from stonic_voice.phrases import (
    ack_words,
    is_listening_sound,
    real_words,
    spoken_words,
    wants_floor,
)

FLOWING_SECS = 0.15
HARD_MAX_SECS = 6.0
SETTLE_SECS = 1.0
SPOKE_RECENTLY_SECS = 1.5
CUT_FAILSAFE_SECS = 0.6
NOD_ECHO_SECS = 0.5
EXPECT_REPLY_SECS = 4.0
STALE_TTS_SECS = 10.0
WHOSE_MAX_SECS = 1.3
OTHERS_SECS = 6.0
DEFAULT_CHARS_PER_SEC = 15.0
MIN_CHARS_PER_SEC = 8.0
MAX_CHARS_PER_SEC = 26.0

_DIRECTION = re.compile(r"\[[^\]]{0,80}\]")


def _shaped(audio: bytes, *, fade_in: bool) -> bytes:
    """16-bit PCM tukre par narm fade-in ya fade-out lagao."""
    samples = np.frombuffer(audio, dtype=np.int16)
    if samples.size == 0:
        return audio
    ramp = np.linspace(0.0, 1.0, samples.size, dtype=np.float32)
    if not fade_in:
        ramp = ramp[::-1]
    return (samples.astype(np.float32) * ramp).astype(np.int16).tobytes()


@dataclass
class _Segment:
    id: int
    text: str
    chars: int
    start: float
    total: float = 0.0
    closed: bool = False
    at: float = 0.0
    told: bool = False


class SpeechHold:
    """Speaker ki aakhri sarhad par playback ko narmi se rokna aur barhana."""

    def __init__(
        self,
        limits: Any,
        *,
        notify: Callable[[dict[str, Any]], Awaitable[Any]] | None = None,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self.limits = limits
        self._notify = notify
        self._now = now

        self.thinking: Callable[[], bool] | None = None
        self._expect_until = 0.0

        self._paused = False
        self._paused_at = 0.0
        self.pause_count = 0
        self._open = asyncio.Event()
        self._open.set()

        self._epoch = 0
        self._fade_out_next = False
        self._last_write = float("-inf")
        self._last_arrival = float("-inf")
        self._tts_opened_at = float("-inf")
        self._closed = False
        self._failsafe: asyncio.Task[None] | None = None

        self.people: Any = None
        self.on_aside: Callable[[str], Awaitable[Any]] | None = None

        self._reply_open = False
        self._tts_open = False
        self._segments: deque[_Segment] = deque()
        self._next_id = 0
        self._played = 0.0
        self._timeline_end = 0.0
        self._rate = DEFAULT_CHARS_PER_SEC
        self._last_told = float("-inf")
        self._spoke = False

    @property
    def paused(self) -> bool:
        return self._paused

    @property
    def remaining_secs(self) -> float:
        return max(0.0, self._timeline_end - self._played)

    def _settle(self) -> None:
        if self._paused:
            return
        quiet_for = self._now() - max(self._last_write, self._last_arrival, self._tts_opened_at)
        if self._tts_open and quiet_for > STALE_TTS_SECS and self.remaining_secs <= 0.02:
            logger.warning(f"Thehrao: awaaz {STALE_TTS_SECS:.0f} s se na bani na baji — 'bol raha hoon' ka nishan saaf")
            self._tts_open = False
        if self._reply_open or self._tts_open or not self._segments:
            return
        if quiet_for > SETTLE_SECS:
            self._segments.clear()
            self._timeline_end = self._played

    def busy(self) -> bool:
        self._settle()
        if self._reply_open or self._tts_open or self.remaining_secs > 0.02:
            return True
        now = self._now()
        if now - self._last_write < 0.25:
            return True
        if self.thinking is not None:
            try:
                return bool(self.thinking())
            except Exception:
                return False
        return now < self._expect_until

    def near_end(self) -> bool:
        if self._reply_open or self._tts_open:
            return False
        reference = self._paused_at if self._paused else self._now()
        spoke_recently = (reference - self._last_write) < SPOKE_RECENTLY_SECS
        remaining = self.remaining_secs
        return (remaining > 0.02 or spoke_recently) and remaining < float(self.limits.near_end_secs)

    def expect_reply(self) -> None:
        if self.thinking is None:
            self._expect_until = self._now() + EXPECT_REPLY_SECS

    def pause(self) -> bool:
        if self._closed or self._paused:
            return False
        now = self._now()
        self._paused = True
        self._paused_at = now
        self.pause_count += 1
        self._fade_out_next = (now - self._last_write) < FLOWING_SECS
        self._open.clear()
        return True

    def resume(self) -> float:
        if not self._paused:
            return 0.0
        self._paused = False
        self._fade_out_next = False
        self._open.set()
        self._drop_failsafe()
        return self._now() - self._paused_at

    def expect_cut(self) -> None:
        if not self._paused or self._failsafe is not None:
            return
        epoch = self._epoch

        async def failsafe() -> None:
            try:
                await asyncio.sleep(CUT_FAILSAFE_SECS)
            except asyncio.CancelledError:
                return
            self._failsafe = None
            if self._paused and self._epoch == epoch:
                logger.info("Thehrao: baari shuru hui magar awaaz kaati nahi gayi — jaari")
                self.resume()

        self._failsafe = asyncio.get_running_loop().create_task(failsafe(), name="stonic-hold-failsafe")

    def _drop_failsafe(self) -> None:
        task, self._failsafe = self._failsafe, None
        if task is not None and task is not asyncio.current_task():
            task.cancel()

    async def _wait_open(self) -> None:
        try:
            await asyncio.wait_for(self._open.wait(), timeout=HARD_MAX_SECS)
        except (asyncio.TimeoutError, TimeoutError):
            logger.warning(f"Thehrao: awaaz {HARD_MAX_SECS:.0f} s se thehri thi aur kisi ne jaari nahi ki — khud jaari")
            self.resume()

    async def play(self, frame: OutputAudioRawFrame, write: Callable[[OutputAudioRawFrame], Awaitable[bool]]) -> bool:
        epoch = self._epoch
        fade_in = False
        if self._paused and self._fade_out_next:
            self._fade_out_next = False
            await write(_copy(frame, _shaped(frame.audio, fade_in=False)))
            fade_in = True
        if self._paused:
            await self._wait_open()
            fade_in = True
        if epoch != self._epoch:
            return False
        ok = await write(_copy(frame, _shaped(frame.audio, fade_in=True)) if fade_in else frame)
        if ok:
            self._last_write = self._now()
            await self._advance(len(frame.audio) / (2.0 * frame.sample_rate * max(1, frame.num_channels)))
        return ok

    async def saw(self, frame: Frame) -> None:
        if isinstance(frame, TTSAudioRawFrame):
            segment = self._open_segment() or self._begin_segment("")
            segment.total += len(frame.audio) / (2.0 * frame.sample_rate * max(1, frame.num_channels))
            self._timeline_end = segment.start + segment.total
            self._last_arrival = self._now()
        elif isinstance(frame, TTSTextFrame):
            self._close_segment()
        elif isinstance(frame, AggregatedTextFrame):
            if getattr(frame, "will_be_spoken", False):
                self._close_segment()
                self._begin_segment(str(frame.text or ""))
        elif isinstance(frame, LLMFullResponseStartFrame):
            self._reply_open = True
        elif isinstance(frame, LLMFullResponseEndFrame):
            self._reply_open = False
            await self._maybe_done()
        elif isinstance(frame, TTSStartedFrame):
            self._tts_open = True
            self._tts_opened_at = self._now()
        elif isinstance(frame, TTSStoppedFrame):
            self._tts_open = False
            self._close_segment()
            await self._maybe_done()

    def _open_segment(self) -> _Segment | None:
        return self._segments[-1] if (self._segments and not self._segments[-1].closed) else None

    def _begin_segment(self, text: str) -> _Segment:
        start = self._timeline_end if self._segments else max(self._timeline_end, self._played)
        self._next_id += 1
        chars = len("".join(_DIRECTION.sub("", text).split()))
        segment = _Segment(id=self._next_id, text=text, chars=chars, start=start)
        self._segments.append(segment)
        self._timeline_end = start
        if text:
            self._spoke = True
        return segment

    def _close_segment(self) -> None:
        segment = self._open_segment()
        if segment is not None:
            segment.closed = True

    def _fraction(self, segment: _Segment) -> float:
        local = self._played - segment.start
        if local <= 0:
            return segment.at
        if segment.closed:
            total = segment.total
        else:
            total = max(segment.total, segment.chars / self._rate, local + 0.3)
        at = 1.0 if total <= 0 else min(1.0, local / total)
        if not segment.closed:
            at = min(at, 0.97)
        segment.at = max(segment.at, at)
        return segment.at

    async def _advance(self, secs: float) -> None:
        self._played += secs
        while self._segments:
            segment = self._segments[0]
            if not segment.closed or self._played < segment.start + segment.total - 0.02:
                break
            if segment.total > 1.0 and segment.chars > 20:
                measured = min(MAX_CHARS_PER_SEC, max(MIN_CHARS_PER_SEC, segment.chars / segment.total))
                self._rate = self._rate * 0.6 + measured * 0.4
            segment.at = 1.0
            await self._tell_position(segment, force=True)
            self._segments.popleft()
        if self._segments:
            await self._tell_position(self._segments[0])
        else:
            await self._maybe_done()

    async def _tell_position(self, segment: _Segment, *, force: bool = False) -> None:
        if not segment.text:
            return
        at = self._fraction(segment)
        now = self._now()
        if segment.told and not force and (now - self._last_told) < float(self.limits.spoken_every_secs):
            return
        data: dict[str, Any] = {"type": "stonic-spoken", "seg": segment.id, "at": round(at, 3)}
        if not segment.told:
            data["text"] = segment.text
            segment.told = True
        self._last_told = now
        self._spoke = True
        await self.tell(data)

    async def _maybe_done(self) -> None:
        if self._reply_open or self._tts_open:
            return
        while self._segments and self._segments[0].total <= 0:
            self._segments.popleft()
        if self._segments or not self._spoke:
            return
        self._spoke = False
        await self.tell({"type": "stonic-spoken", "done": True})

    async def cut(self) -> None:
        current = self._segments[0] if self._segments else None
        had = bool(self._segments) or self._reply_open or self._tts_open or self._spoke
        data: dict[str, Any] = {"type": "stonic-spoken", "cut": True}
        if current is not None and current.text and current.told:
            data.update(seg=current.id, at=round(self._fraction(current), 3))
        self._epoch += 1
        self._segments.clear()
        self._played = 0.0
        self._timeline_end = 0.0
        self._reply_open = False
        self._tts_open = False
        self._spoke = False
        self._paused = False
        self._fade_out_next = False
        self._open.set()
        self._drop_failsafe()
        if had:
            await self.tell(data)

    def close(self) -> None:
        self._closed = True
        self._paused = False
        self._open.set()
        self._drop_failsafe()

    async def aside(self, text: str) -> None:
        if self.on_aside is not None:
            await self.on_aside(text)

    async def tell(self, data: dict[str, Any]) -> None:
        if self._notify is None:
            return
        try:
            await self._notify(data)
        except Exception as error:  # noqa: BLE001
            logger.debug(f"Thehrao: app ko khabar nahi gayi ({data.get('type')}): {error}")


def _copy(frame: OutputAudioRawFrame, audio: bytes) -> OutputAudioRawFrame:
    return TTSAudioRawFrame(audio=audio, sample_rate=frame.sample_rate, num_channels=frame.num_channels)


class HoldOutputTransport(SmallWebRTCOutputTransport):
    """WebRTC output transport gated by `SpeechHold`."""

    def __init__(self, client: Any, params: Any, *, hold: SpeechHold, **kwargs: Any) -> None:
        super().__init__(client, params, **kwargs)
        self._hold = hold

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        if isinstance(frame, (EndFrame, CancelFrame)):
            self._hold.close()
        elif direction == FrameDirection.DOWNSTREAM:
            await self._hold.saw(frame)
        await super().process_frame(frame, direction)
        if isinstance(frame, InterruptionFrame):
            await self._hold.cut()

    async def write_audio_frame(self, frame: OutputAudioRawFrame) -> bool:
        write = super().write_audio_frame
        if not isinstance(frame, TTSAudioRawFrame):
            return await write(frame)
        return await self._hold.play(frame, write)


class HoldTransport(SmallWebRTCTransport):
    """SmallWebRTCTransport whose output uses `HoldOutputTransport`."""

    def __init__(self, *args: Any, hold: SpeechHold, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._hold = hold

    def output(self) -> SmallWebRTCOutputTransport:
        if not self._output:
            self._output = HoldOutputTransport(self._client, self._params, hold=self._hold, name=self._input_name)
        return self._output


@dataclass
class _Suspect:
    started: float
    sound_since: float | None
    quiet_since: float | None = None
    heard_at: float | None = None
    whose_since: float | None = None


class HoldTurnStartStrategy(BaseUserTurnStartStrategy):
    """User bolna shuru kare to pehle lamha bhar thehar kar asli baat vs shor/haami parakhna."""

    def __init__(
        self,
        *,
        hold: SpeechHold,
        now: Callable[[], float] = time.monotonic,
        **kwargs: Any,
    ) -> None:
        super().__init__(**kwargs)
        self._hold = hold
        self._limits = hold.limits
        self._now = now
        self._turn_open = False
        self._suspect: _Suspect | None = None
        self._watchers: set[asyncio.Task[Any]] = set()
        self._alarms: deque[float] = deque()
        self._deaf_until = 0.0
        self._nod_at: float | None = None
        self._nod_words: list[str] = []
        self._others_until = 0.0

    async def handle_user_turn_started(self) -> None:
        self._turn_open = True
        self._suspect = None
        self._nod_at = None
        self._hold.expect_cut()

    async def handle_user_turn_stopped(self) -> None:
        self._turn_open = False
        self._hold.expect_reply()

    async def cleanup(self) -> None:
        self._suspect = None
        for task in list(self._watchers):
            await self.task_manager.cancel_task(task)
        self._watchers.clear()
        await super().cleanup()

    async def process_frame(self, frame: Frame) -> ProcessFrameResult:
        if isinstance(frame, VADUserStartedSpeakingFrame):
            return await self._on_sound()
        if isinstance(frame, VADUserStoppedSpeakingFrame):
            suspect = self._suspect
            if suspect is not None:
                suspect.sound_since = None
                suspect.quiet_since = self._now()
        elif isinstance(frame, TranscriptionFrame):
            return await self._on_final(str(frame.text or "").strip())
        elif isinstance(frame, InterimTranscriptionFrame):
            return await self._on_interim(str(frame.text or "").strip())
        return ProcessFrameResult.CONTINUE

    async def _on_sound(self) -> ProcessFrameResult:
        if self._turn_open:
            return ProcessFrameResult.CONTINUE
        now = self._now()
        suspect = self._suspect
        if suspect is not None:
            suspect.sound_since = now
            suspect.quiet_since = None
            return ProcessFrameResult.CONTINUE
        if not self._hold.busy():
            await self.trigger_user_turn_started()
            return ProcessFrameResult.STOP
        if now < self._deaf_until or now < self._others_until:
            return ProcessFrameResult.CONTINUE
        self._suspect = suspect = _Suspect(started=now, sound_since=now)
        self._hold.pause()
        task = self.task_manager.create_task(self._watch(suspect), f"{self}::hold_watch")
        self._watchers.add(task)
        task.add_done_callback(self._watchers.discard)
        return ProcessFrameResult.CONTINUE

    async def _on_interim(self, text: str) -> ProcessFrameResult:
        if self._turn_open or not text:
            return ProcessFrameResult.CONTINUE
        suspect = self._suspect
        if suspect is None and not self._hold.busy():
            return ProcessFrameResult.CONTINUE
        if wants_floor(text):
            return await self._commit("rokne ka lafz")
        if len(real_words(text)) >= int(self._limits.interrupt_words):
            whose = self._whose(text)
            if whose == "aside":
                self._let_them_talk(suspect)
                return ProcessFrameResult.CONTINUE
            if whose == "wait":
                if suspect is not None:
                    suspect.heard_at = self._now()
                    suspect.whose_since = suspect.whose_since or self._now()
                return ProcessFrameResult.CONTINUE
            return await self._commit("asli baat (Google likh raha hai)")
        insists = None if self._hold.near_end() else self._insists(text)
        if insists:
            return await self._commit(insists)
        if suspect is not None:
            suspect.heard_at = self._now()
        return ProcessFrameResult.CONTINUE

    async def _on_final(self, text: str) -> ProcessFrameResult:
        if self._turn_open or not text:
            return ProcessFrameResult.CONTINUE
        suspect = self._suspect
        if suspect is None and not self._hold.busy():
            await self.trigger_user_turn_started()
            return ProcessFrameResult.STOP
        if not wants_floor(text) and real_words(text) and self._whose(text) == "aside":
            self._let_them_talk(suspect)
            await self.trigger_reset_aggregation()
            await self._hold.aside(text)
            return ProcessFrameResult.CONTINUE
        if wants_floor(text) or real_words(text):
            return await self._commit("pakka jumla")
        if is_listening_sound(text) and self._hold.near_end():
            self._suspect = None
            self._hold.resume()
            logger.info(f"Thehrao: jawab ke aakhir par chhota jawab ({len(text)} huroof) — Stonic poora bolta hai, jawab dimagh tak")
            await self.trigger_user_turn_started(enable_interruptions=False)
            return ProcessFrameResult.STOP
        insists = self._insists(text)
        if insists:
            return await self._commit(insists)
        await self.trigger_reset_aggregation()
        self._suspect = None
        held = self._hold.resume()
        if ack_words(text):
            self._nod_at = self._now()
            self._nod_words = spoken_words(text)
        logger.info(f"Thehrao: sunne ka ishara ({len(text)} huroof) — {held:.1f} s baad wahin se jaari")
        await self._hold.tell({"type": "stonic-hold", "state": "nod", "text": text})
        return ProcessFrameResult.CONTINUE

    def _whose(self, text: str) -> str:
        people = self._hold.people
        called = getattr(people, "called", None)
        whose = getattr(people, "whose", None)
        if people is None or (callable(called) and called(text)) or not callable(whose):
            return "let"
        return whose()

    def _let_them_talk(self, suspect: _Suspect | None) -> None:
        self._suspect = None
        held = self._hold.resume()
        self._others_until = self._now() + OTHERS_SECS
        if suspect is not None:
            logger.info(f"Thehrao: kisi aur ki awaaz — {held:.1f} s baad wahin se jaari")

    def _insists(self, text: str) -> str | None:
        acks = ack_words(text)
        if not acks:
            return None
        if len(acks) > int(self._limits.ack_words_max):
            return "haami zor de kar (bar bar)"
        if self._nod_at is not None:
            since = self._now() - self._nod_at
            echo = since < NOD_ECHO_SECS and spoken_words(text) == self._nod_words
            if since <= float(self._limits.insist_secs) and not echo:
                return "haami dobara (pehli par Stonic bolta raha)"
        return None

    async def _commit(self, why: str) -> ProcessFrameResult:
        suspect, self._suspect = self._suspect, None
        waited = f"{self._now() - suspect.started:.1f} s mein" if suspect is not None else "bina thehrao"
        logger.info(f"Thehrao: {why} — {waited} faisla, Stonic chup, user ki baari")
        await self.trigger_user_turn_started()
        return ProcessFrameResult.STOP

    async def _watch(self, suspect: _Suspect) -> None:
        limits = self._limits
        while self._suspect is suspect:
            now = self._now()
            heard = suspect.heard_at
            if suspect.whose_since is not None:
                whose = self._whose("")
                if whose == "aside":
                    self._let_them_talk(suspect)
                    return
                if whose == "let" or (now - suspect.whose_since) > WHOSE_MAX_SECS:
                    await self._commit("asli baat (awaaz pehchani gayi)" if whose == "let" else "asli baat (awaaz pakki nahi)")
                    return
            if suspect.sound_since is not None:
                deadline = max(suspect.sound_since, heard or 0.0) + float(limits.max_hold_secs)
                why = "lagataar awaaz, koi lafz nahi"
            elif heard is not None:
                deadline = max(suspect.quiet_since or 0.0, heard) + float(limits.final_wait_secs)
                why = "kaccha lafz aaya, pakka jumla nahi"
            else:
                deadline = (suspect.quiet_since or now) + float(limits.no_words_secs)
                why = "shor (koi lafz nahi)"
            if now >= deadline:
                await self._false_alarm(suspect, why)
                return
            await asyncio.sleep(min(0.05, deadline - now))

    async def _false_alarm(self, suspect: _Suspect, why: str) -> None:
        if self._suspect is not suspect:
            return
        self._suspect = None
        self._hold.resume()
        if suspect.heard_at is not None:
            await self._hold.tell({"type": "stonic-hold", "state": "noise"})
        now = self._now()
        logger.info(f"Thehrao: {why} — {now - suspect.started:.1f} s baad wahin se jaari")
        window = float(self._limits.false_alarm_window_secs)
        self._alarms.append(now)
        while self._alarms and now - self._alarms[0] > window:
            self._alarms.popleft()
        if len(self._alarms) >= int(self._limits.false_alarm_limit):
            self._alarms.clear()
            self._deaf_until = now + window
            logger.info(
                f"Thehrao: {window:.0f} s mein bar bar shor — agle {window:.0f} s awaaz par nahi thehrega, sirf lafzon par rukega"
            )
