"""Speaker identification & turn-level privacy enforcement (Stonic parity)."""
from __future__ import annotations

import os
import queue
import re
import threading
import time
from collections import deque
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from typing import Any

import numpy as np
from loguru import logger

from stonic_voice import host, safety, voice_id
from stonic_voice.voice_id import RATE, Burst, Person

OWNER_ID = "owner"
MAX_PEOPLE = 12
MAX_TEMPLATES = 3
MAX_NAME = 40

LOOK_BACK = 1.5
WENT_ON = 0.4
JOIN_WITHIN = 2.5
JOIN_UNDER_SECS = 1.6
PRIOR_SECS = 300.0
PENDING_SECS = 40.0
ALIKE = 0.25
OWNER_FRESH_SECS = 180.0
AWAY_SECS = 60.0
LEARN_SECS = 8.0
MAX_GUESTS = 8


@dataclass(frozen=True)
class PeopleConfig:
    on: bool = False
    unknown: str = "talk"
    people: tuple[Person, ...] = ()

    @property
    def owner(self) -> Person | None:
        return next((person for person in self.people if person.owner), None)

    @property
    def ready(self) -> bool:
        return self.on and self.owner is not None


def _clean(value: Any, limit: int = MAX_NAME) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[\x00-\x1f\x7f<>]", " ", str(value or ""))).strip()[:limit]


def _templates(raw: Any) -> tuple[np.ndarray, ...]:
    found: list[np.ndarray] = []
    for item in (raw if isinstance(raw, list) else []):
        try:
            vector = np.asarray(item, np.float32)
        except (TypeError, ValueError):
            continue
        if vector.shape == (voice_id.DIM,) and np.isfinite(vector).all() and float(np.linalg.norm(vector)) > 0.1:
            found.append(voice_id.unit(vector))
    return tuple(found[-MAX_TEMPLATES:])


def parse_people(raw: Any) -> PeopleConfig:
    if not isinstance(raw, dict) or raw.get("on") is not True:
        return PeopleConfig()
    people: list[Person] = []
    seen: set[str] = set()
    for item in (raw.get("people") if isinstance(raw.get("people"), list) else [])[:MAX_PEOPLE]:
        if not isinstance(item, dict):
            continue
        person_id = _clean(item.get("id"))
        templates = _templates(item.get("templates"))
        owner = person_id == OWNER_ID
        name = _clean(item.get("name"))
        if not person_id or person_id in seen or not templates or (not name and not owner):
            continue
        seen.add(person_id)
        people.append(
            Person(
                id=person_id,
                name=name,
                relation=_clean(item.get("relation")),
                owner=owner,
                can_work=owner or item.get("can_work") is True,
                can_know=owner or item.get("can_know") is True,
                templates=templates,
            )
        )
    return PeopleConfig(
        on=True,
        unknown="ignore" if raw.get("unknown") == "ignore" else "talk",
        people=tuple(people),
    )


@dataclass(frozen=True)
class Speaker:
    kind: str
    person: Person | None = None
    number: int = 0
    sure: bool = False
    typed: bool = False
    also: tuple["Speaker", ...] = ()

    @property
    def key(self) -> str:
        if self.kind == "guest":
            return f"guest-{self.number}"
        if self.person is not None and self.kind != "unsure":
            return self.person.id
        return self.kind

    @property
    def is_owner(self) -> bool:
        return self.kind == "owner"

    @property
    def only_owner(self) -> bool:
        return self.kind == "owner" and not self.also

    @property
    def can_work(self) -> bool:
        return self._may("can_work")

    @property
    def can_know(self) -> bool:
        return self._may("can_know")

    def _may(self, right: str) -> bool:
        mine = self.kind == "owner" or (self.kind == "known" and bool(getattr(self.person, right, False)))
        return mine and all(other._may(right) for other in self.also)


@dataclass
class Guest:
    number: int
    total: np.ndarray
    secs: float = 0.0
    pieces: list[np.ndarray] = field(default_factory=list)

    @property
    def centre(self) -> np.ndarray:
        return voice_id.unit(self.total)

    def add(self, vector: np.ndarray, secs: float) -> None:
        self.total = self.total + vector * max(0.5, secs)
        self.secs += secs
        self.pieces = [*self.pieces[-11:], vector]


class Tracker:
    def __init__(self, people: Sequence[Person], now: Callable[[], float]) -> None:
        self.people: tuple[Person, ...] = tuple(people)
        self._now = now
        self.guests: list[Guest] = []
        self._made = 0
        self._pending: list[tuple[np.ndarray, float, float]] = []
        self._last: Speaker | None = None
        self._last_at: float = 0.0
        self.owner_at: float | None = None

    def _owner(self, **kw: Any) -> Speaker:
        return Speaker("owner", next((person for person in self.people if person.owner), None), **kw)

    def read(self, vector: np.ndarray, secs: float) -> Speaker | None:
        found = voice_id.match(vector, secs, self.people)
        near, guest = max(
            ((float(guest.centre @ vector), guest) for guest in self.guests),
            key=lambda item: item[0],
            default=(-1.0, None),
        )
        if guest is not None and near >= voice_id.SAME_GUEST and near > found.score + voice_id.MARGIN:
            return Speaker("guest", number=guest.number, sure=True)
        if found.kind == "person" and found.person is not None:
            return Speaker("owner" if found.person.owner else "known", person=found.person, sure=True)
        if found.kind == "stranger":
            again = guest is not None and near >= voice_id.MAYBE_GUEST and near > found.score + voice_id.MARGIN
            return Speaker("guest", number=guest.number if again else 0, sure=True)
        return None

    def met(self, person: Person) -> Speaker:
        self._pending.clear()
        return self._remember(Speaker("known", person=person, sure=True))

    def typed(self) -> Speaker:
        self._pending.clear()
        return self._remember(self._owner(sure=True, typed=True))

    def settle(self, readings: Sequence[tuple[np.ndarray, float]]) -> Speaker:
        found: dict[str, Speaker] = {}
        unsure: list[tuple[np.ndarray, float]] = []
        for vector, secs in readings:
            speaker = self._claim(self.read(vector, secs), vector, secs)
            if speaker is None:
                unsure.append((vector, secs))
                continue
            found.pop(speaker.key, None)
            found[speaker.key] = speaker
        if found:
            self._pending.clear()
            *others, last = found.values()
            return self._remember(replace(last, also=tuple(others)))
        return self._remember(self._weigh(unsure))

    def _claim(self, speaker: Speaker | None, vector: np.ndarray, secs: float) -> Speaker | None:
        if speaker is None or speaker.kind != "guest":
            return speaker
        guest = next((item for item in self.guests if item.number == speaker.number), None)
        if guest is None:
            self._made += 1
            guest = Guest(self._made, np.zeros(voice_id.DIM, np.float32))
            self.guests = [*self.guests, guest][-MAX_GUESTS:]
        guest.add(vector, secs)
        return replace(speaker, number=guest.number)

    def _weigh(self, unsure: Sequence[tuple[np.ndarray, float]]) -> Speaker:
        now = self._now()
        prior = self._last if self._last is not None and now - self._last_at <= PRIOR_SECS else None
        if not unsure:
            if prior is not None and prior.kind == "guest":
                return Speaker("unsure", number=prior.number)
            return self._same_as(prior)
        self._pending = [item for item in self._pending if now - item[2] <= PENDING_SECS]
        for vector, secs in unsure:
            if self._pending and float(voice_id.unit(sum(old * length for old, length, _at in self._pending)) @ vector) < ALIKE:
                self._pending = []
            self._pending = [*self._pending[-5:], (vector, secs, now)]
        total = sum(secs for _vector, secs, _at in self._pending)
        centre = voice_id.unit(sum(vector * secs for vector, secs, _at in self._pending))
        if len(self._pending) > 1:
            speaker = self._claim(self.read(centre, total), centre, total)
            if speaker is not None:
                self._pending.clear()
                return speaker
        if prior is None or prior.is_owner:
            return self._same_as(prior)
        near = voice_id.match(centre, total, self.people)
        if prior.kind == "known" and near.person is not None and near.person.id == prior.key:
            return self._same_as(prior)
        return Speaker("unsure", person=prior.person, number=prior.number)

    def _same_as(self, prior: Speaker | None) -> Speaker:
        return self._owner() if prior is None else Speaker(prior.kind, prior.person, number=prior.number)

    def _remember(self, speaker: Speaker) -> Speaker:
        now = self._now()
        if speaker.sure:
            self._last, self._last_at = speaker, now
            if speaker.only_owner:
                self.owner_at = now
        elif self._last is not None and speaker.key == self._last.key:
            self._last_at = now
        return speaker

    def owner_fresh(self) -> bool:
        return self.owner_at is not None and self._now() - self.owner_at <= OWNER_FRESH_SECS


@dataclass(eq=False)
class _Turn:
    start: int
    end: int | None = None


class People:
    def __init__(
        self,
        config: PeopleConfig,
        names: Sequence[str] = (),
        model: Callable[[], Any] = voice_id.SpeakerModel,
        detector: Callable[[], Any] = voice_id.SpeechDetector,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self.config = config
        self._now = now
        self._make_model, self._make_detector = model, detector
        self._lock = threading.RLock()
        self._tracker = Tracker(config.people, now)
        self._names = {word.lower() for name in names for word in str(name or "").split() if len(word) > 2}
        self._inbox: queue.SimpleQueue[tuple[bytes, int] | None] = queue.SimpleQueue()
        self._splitter: voice_id.Splitter | None = None
        self._bursts: deque[Burst] = deque(maxlen=24)
        self._turns: list[_Turn] = []
        self._cut = 0
        self._fed = 0
        self._thread: threading.Thread | None = None
        self._failed = False
        self._closed = False
        self._paused = False
        self.current: Speaker | None = None
        self._given: list[Burst] = []
        self._trusted = False
        self._lent: Speaker | None = None
        self._visitors: list[str] = []
        self._owner_line_at: float | None = None
        self._met: set[str] = set()
        self.on_change: Callable[[Speaker], None] | None = None
        self.on_met: Callable[[int, Person], None] | None = None

    @property
    def ignores_unknown(self) -> bool:
        return self.config.unknown == "ignore"

    def start(self) -> None:
        if self._thread is None and not self._closed:
            self._thread = threading.Thread(target=self._run, name="stonic-people", daemon=True)
            self._thread.start()

    def close(self) -> None:
        self._closed = True
        self._inbox.put(None)

    def audio(self, data: bytes, rate: int) -> None:
        if self._failed or self._closed or self._paused:
            return
        self._fed += round((len(data) // 2) * RATE / max(1, rate))
        self._inbox.put((data, rate))

    def turn(self, speaking: bool) -> None:
        if self._failed or self._closed or self._paused:
            return
        self._mark_turn(speaking, self._fed)

    def _run(self) -> None:
        try:
            model, detector = self._make_model(), self._make_detector()
        except Exception as error:  # noqa: BLE001
            logger.warning(f"Voices: pehchan ka model na khula — {type(error).__name__}: {error}")
            self._failed = True
            return
        self._splitter = voice_id.Splitter(detector)
        while True:
            item = self._inbox.get()
            if item is None:
                return
            try:
                self._take(model, *item)
            except Exception as error:  # noqa: BLE001
                logger.warning(f"Voices: is tukre ka hisaab na hua — {type(error).__name__}: {error}")

    def _take(self, model: Any, data: bytes, rate: int) -> None:
        splitter = self._splitter
        if splitter is None:
            return
        for event, burst in splitter.feed(voice_id.to_samples(data, rate)):
            if event == "start":
                with self._lock:
                    self._bursts.append(burst)
                    for old in list(self._bursts)[:-4]:
                        old.frames.clear()
            elif event == "check":
                self._measure(model, burst)

    def _mark_turn(self, speaking: bool, position: int) -> None:
        with self._lock:
            running = self._turns[-1] if self._turns and self._turns[-1].end is None else None
            if speaking and running is None:
                self._turns.append(_Turn(position))
            elif not speaking:
                self._cut = position
                if running is not None:
                    running.end = position

    def _measure(self, model: Any, burst: Burst) -> None:
        alone = frames = list(burst.frames)
        secs = min(burst.secs, voice_id.SCORE_SECS)
        earlier: np.ndarray | None = None
        if burst.secs < JOIN_UNDER_SECS:
            with self._lock:
                before = [
                    item for item in self._bursts
                    if item is not burst and item.end <= burst.start and item.start >= self._cut
                ]
            at = burst.start
            for item in reversed(before):
                if at - item.end > JOIN_WITHIN or not item.frames or secs >= 4.0:
                    break
                frames = [*item.frames, *frames]
                secs += min(item.secs, voice_id.SCORE_SECS)
                at = item.start
                earlier = item.vector if earlier is None else earlier
        if secs < voice_id.MIN_SECS:
            return
        started = time.perf_counter()
        vector = (
            model.embed(np.concatenate(alone))
            if earlier is not None and burst.secs >= voice_id.MIN_SECS
            else None
        )
        if vector is not None and float(vector @ earlier) < ALIKE:
            secs = burst.secs
        else:
            vector = model.embed(np.concatenate(frames)[-int(voice_id.SCORE_SECS * RATE):])
        took = round((time.perf_counter() - started) * 1000)
        with self._lock:
            burst.vector, burst.vector_secs = vector, min(secs, voice_id.SCORE_SECS)
            found = voice_id.match(vector, burst.vector_secs, self._tracker.people)
            logger.debug(
                f"Voices: {burst.vector_secs:.1f} s awaaz — {found.kind} {found.score:.2f} / {found.second:.2f} ({took} ms)"
            )
            changed = self._late(burst)
        if changed is not None and self.on_change is not None:
            self.on_change(changed)

    def settle(self, speaking: bool = False) -> Speaker:
        with self._lock:
            self._turns, turns = [turn for turn in self._turns if speaking and turn.end is None], self._turns
            if not turns:
                self._given = []
                return self._tracker.typed()
            fresh = [
                burst
                for burst in self._bursts
                if (burst.used is None or burst.end - burst.used > WENT_ON)
                and any(
                    burst.end >= turn.start - LOOK_BACK and (turn.end is None or burst.start <= turn.end)
                    for turn in turns
                )
            ]
            self._given = fresh
            for burst in fresh:
                burst.used = burst.end
            return self._tracker.settle([(burst.vector, burst.vector_secs) for burst in fresh if burst.vector is not None])

    def skip(self) -> None:
        with self._lock:
            self._turns = [turn for turn in self._turns if turn.end is None]

    def aside(self) -> Speaker:
        with self._lock:
            burst = self._bursts[-1] if self._bursts else None
            self._given = [burst] if burst is not None else []
            if burst is not None:
                burst.used = burst.end
            return self._tracker.settle(
                [(burst.vector, burst.vector_secs)] if burst is not None and burst.vector is not None else []
            )

    def _late(self, burst: Burst) -> Speaker | None:
        current = self.current
        if current is None or current.sure or burst not in self._given or burst.vector is None:
            return None
        speaker = self._tracker.read(burst.vector, burst.vector_secs)
        if speaker is None or speaker.key == current.key:
            return None
        self.begin(self._tracker.settle([(burst.vector, burst.vector_secs)]))
        return self.current

    def whose(self) -> str:
        with self._lock:
            burst = self._bursts[-1] if self._bursts else None
            if self._failed or self._paused or self._splitter is None or burst is None:
                return "let"
            if not burst.open and self._splitter.position - burst.end > LOOK_BACK:
                return "let"
            if burst.vector is None:
                return "wait" if burst.open else "let"
            speaker = self._tracker.read(burst.vector, burst.vector_secs)
            if speaker is None:
                score = voice_id.match(burst.vector, burst.vector_secs, self._tracker.people).score
                return "wait" if burst.open and burst.vector_secs < 2.0 and score < 0.36 else "let"
            if speaker.is_owner or (self.current is not None and speaker.key == self.current.key):
                return "let"
            return "aside"

    def called(self, text: str) -> bool:
        return bool(self._names) and any(
            word.strip(".,!?؟۔।\"'").lower() in self._names for word in str(text or "").split()
        )

    def begin(self, speaker: Speaker) -> None:
        self.current = speaker
        self._trusted = (
            speaker.only_owner and (speaker.sure or self._tracker.owner_fresh())
        )

    def begin_own(self) -> None:
        self.current = self._lent
        self._trusted = self._lent is None

    @staticmethod
    def label(speaker: Speaker) -> str:
        if speaker.kind == "guest":
            return f"voice {speaker.number}"
        return speaker.person.name if speaker.person is not None else ""

    def note(self, speaker: Speaker, waited: float = 0.0) -> dict[str, Any] | None:
        now = self._now()
        owner = self.config.owner
        owner_name = owner.name if owner is not None else ""
        if speaker.only_owner:
            visitors, self._visitors = self._visitors, []
            since, self._owner_line_at = self._owner_line_at, now
            if not visitors:
                return None
            return {
                "kind": "voice",
                "who": "owner",
                "owner": owner_name,
                "visitors": visitors,
                "back": since is not None and now - since >= AWAY_SECS,
            }
        facts: dict[str, Any] = {
            "kind": "voice",
            "who": speaker.kind,
            "owner": owner_name,
            "first": speaker.key not in self._met,
        }
        self._met.add(speaker.key)
        if speaker.kind == "known" and speaker.person is not None:
            facts.update(
                name=speaker.person.name,
                relation=speaker.person.relation,
                work=speaker.can_work,
                know=speaker.can_know,
            )
        elif speaker.kind == "guest" or speaker.number:
            facts["number"] = speaker.number
        elif speaker.kind == "unsure" and speaker.person is not None:
            facts["name"] = speaker.person.name
        others = [name for name in (self.label(other) for other in speaker.also) if name]
        if others:
            facts["also"] = others
        if waited >= 5:
            facts["waited"] = round(waited)
        name = self.label(speaker)
        if speaker.kind in ("known", "guest") and name and name not in self._visitors:
            self._visitors = [*self._visitors[-4:], name]
        if speaker.is_owner:
            self._owner_line_at = now
        return facts

    @staticmethod
    def public(speaker: Speaker) -> dict[str, Any]:
        guess = speaker.person if speaker.kind in ("known", "unsure") else None
        known = guess if guess is not None and not guess.owner else None
        return {
            "type": "stonic-who",
            "who": speaker.kind,
            "sure": speaker.sure,
            "typed": speaker.typed,
            "number": speaker.number if speaker.kind in ("guest", "unsure") else 0,
            "id": known.id if known is not None else "",
            "name": known.name if known is not None else "",
        }

    def gate(self, name: str, args: Mapping[str, Any], memory_dir: str = "") -> str | None:
        speaker = self.current
        owner = self.config.owner
        owner_name = owner.name if owner is not None and owner.name else "the owner"
        if speaker is None or speaker.only_owner:
            if self._trusted or not _risky(name, args):
                return None
            return (
                f"NOT RUN YET: deleting needs {owner_name}'s own voice, and the last words were too short "
                "to be sure of it. Ask them to say it in one full sentence, then call this tool again."
            )
        if name in EVERYONE_TOOLS or (name == VOICES_PREFIX + VOICE_TOOL and self._newcomer(speaker)):
            return None
        if name.startswith(VOICES_PREFIX) or _risky(name, args):
            return f"NOT RUN: only {owner_name} can ask for this, and someone else is speaking now. Tell them so in one friendly line."
        private = name in PRIVATE_TOOLS or _touches_private(args, memory_dir)
        if private and not speaker.can_know:
            return f"NOT RUN: this is private to {owner_name}, and someone else is speaking now. Tell them so in one friendly line."
        if not private and not speaker.can_work:
            return f"NOT RUN: {owner_name} has not allowed the person speaking now to give work here. Tell them so in one friendly line."
        if args.get("run_in_background") or name.endswith("agent_task"):
            self._lent = speaker
        return None

    @staticmethod
    def _newcomer(speaker: Speaker | None) -> bool:
        return (
            speaker is not None
            and speaker.kind in ("guest", "unsure")
            and speaker.number > 0
            and not speaker.also
        )

    def teach(
        self,
        name: str,
        relation: str = "",
        can_work: bool | None = None,
        can_know: bool | None = None,
    ) -> dict[str, Any]:
        name = _clean(name)
        with self._lock:
            people = self._tracker.people
            known = next(
                (item for item in people if name and item.name.lower() == name.lower() and not item.owner),
                None,
            )
            guests = self._tracker.guests
            number = (
                self.current.number
                if self.current is not None and self._newcomer(self.current)
                else 0
            )
            if number:
                can_work = can_know = None
                if not name or not _clean(relation):
                    return {"state": "relation"}
                if self.config.owner is not None and _same_name(name, self.config.owner.name):
                    return {"state": "owner_name"}
                if known is not None:
                    return {"state": "taken"}
                guest = next((item for item in guests if item.number == number), None)
            elif known is not None and (can_work is not None or can_know is not None):
                guest = None
            else:
                guest = guests[-1] if guests else None
            if not name or (guest is None and known is None):
                return {"state": "nobody"}
            if guest is None:
                state, base = "updated", known
            else:
                if guest.secs < LEARN_SECS or len(guest.pieces) < 2:
                    return {"state": "more", "heard": round(guest.secs, 1), "need": LEARN_SECS}
                lesson = voice_id.blend(np.stack(guest.pieces))
                if not lesson.ok:
                    return {"state": "unclear"}
                if known is None and len(people) >= MAX_PEOPLE:
                    return {"state": "full"}
                base, state = (known or Person(id=f"v{os.urandom(5).hex()}", name=name)), "saved"
                base = replace(base, templates=(*base.templates, lesson.vector)[-MAX_TEMPLATES:])
                self._tracker.guests = [item for item in self._tracker.guests if item is not guest]
            person = replace(
                base,
                relation=_clean(relation) or base.relation,
                can_work=base.can_work if can_work is None else bool(can_work),
                can_know=base.can_know if can_know is None else bool(can_know),
            )
            self._replace(tuple([item for item in people if item.id != person.id] + [person]))
            if number:
                self.current = self._tracker.met(person)
                self._visitors = [
                    person.name if item == f"voice {number}" else item for item in self._visitors
                ]
        if guest is not None and self.on_met is not None:
            self.on_met(guest.number, person)
        return {"state": state, "person": person, "own": bool(number)}

    def update(self, config: PeopleConfig) -> None:
        with self._lock:
            self._paused = not config.ready
            if self._paused:
                self._tracker = Tracker(self.config.people, self._now)
                self._bursts.clear()
                self._turns.clear()
                self._visitors.clear()
                self._given, self._lent, self.current, self._trusted = [], None, None, True
                return
            self.config = config
            self._replace(config.people)

    def _replace(self, people: tuple[Person, ...]) -> None:
        self.config = replace(self.config, people=people)
        self._tracker.people = people
        current = self.current
        if current is None or current.person is None:
            return
        fresh = next((person for person in people if person.id == current.person.id), None)
        self.current = replace(current, person=fresh) if fresh is not None else Speaker("unsure")


VOICES_SERVER = "voices"
VOICES_PREFIX = f"mcp__{VOICES_SERVER}__"
VOICE_TOOL = "remember_voice"
VOICE_TOOL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "name": {"type": "string", "description": ""},
        "relation": {"type": "string", "description": ""},
        "may_give_work": {"type": "boolean", "description": ""},
        "may_know_private": {"type": "boolean", "description": ""},
    },
    "required": ["name"],
}


def _same_name(said: str, owner: str) -> bool:
    other, one = set(owner.lower().split()), set(said.lower().split())
    return bool(one) and bool(other) and (one <= other or other <= one)


def voice_tool_reply(people: People, args: dict[str, Any]) -> tuple[str, bool]:
    def flag(name: str) -> bool | None:
        value = args.get(name)
        return value if isinstance(value, bool) else None

    done = people.teach(
        str(args.get("name") or ""),
        str(args.get("relation") or ""),
        flag("may_give_work"),
        flag("may_know_private"),
    )
    state = done["state"]
    if state in ("saved", "updated"):
        person = done["person"]
        host.emit(
            "voice",
            id=person.id,
            name=person.name,
            relation=person.relation,
            can_work=person.can_work,
            can_know=person.can_know,
            templates=[[round(float(value), 6) for value in template] for template in person.templates],
        )
        rights = (
            f"May give you work: {'yes' if person.can_work else 'no'}. "
            f"May know private things: {'yes' if person.can_know else 'no'}."
        )
        if state == "saved":
            tell = " Tell them in half a line that you will know their voice from now on." if done["own"] else ""
            return f"Saved: you now know {person.name} by voice, here and in every later conversation. {rights}{tell}", True
        return f"Updated for {person.name}. {rights}", True
    owner = people.config.owner
    owner_name = owner.name if owner is not None and owner.name else "the owner"
    return {
        "relation": f"NOT SAVED YET: ask them how they are related to {owner_name}, then call this tool again with the relation.",
        "owner_name": (
            f"NOT SAVED: this voice does not sound like {owner_name}, and a name alone cannot change that. "
            f"Carry on with everyday things. If it really is {owner_name}, they can type to you, or teach their voice again in Settings, Voice Recognition."
        ),
        "taken": (
            f"NOT SAVED: you already know someone by this name, and this voice is a different one. If it is another person, "
            f"ask for their full name and call this tool again with it. If they say they are the one you know, {owner_name} has to confirm it."
        ),
        "more": (
            f"NOT SAVED YET: only {done.get('heard', 0)} seconds of that voice so far, about {LEARN_SECS:.0f} are needed. "
            "Ask them to tell you a little about themselves, then call this tool again."
        ),
        "nobody": "NOT SAVED: no new voice has spoken in this conversation yet. Ask that person to say a few sentences to you, then call this tool again.",
        "unclear": "NOT SAVED: that voice was mixed with other voices or noise. Ask them to say a few sentences alone, then call this tool again.",
        "full": f"NOT SAVED: {MAX_PEOPLE} voices are already known. One can be removed in Settings, Voice Recognition.",
    }[state], False


_APP = "mcp__stonic__"
EVERYONE_TOOLS = frozenset({
    "WebSearch",
    f"{_APP}web_search",
    f"{_APP}show_visual",
    f"{_APP}play_media",
    f"{_APP}media_control",
    f"{_APP}close_panel",
})
PRIVATE_TOOLS = {
    f"{_APP}{name}"
    for name in (
        "recall",
        "query_recent_chat",
        "remember",
        "memory",
        "remember_photo",
        "remember_face",
        "look_at_camera",
        "take_screenshot",
        "manage_notes",
        "manage_tasks",
        "clipboard_read",
        "visual_pages",
        "open_info_panel",
    )
} | {"CronCreate", "CronList", "CronDelete"}
_APP_DATA = re.compile(r"\\(?:stonic ai|arial)(?:\\|[\"\']|$)|\\\.claude\\", re.I)


def _risky(name: str, args: Mapping[str, Any]) -> bool:
    return name in safety.SHELL_TOOLS and safety.deletes(str(args.get("command") or ""))


def _touches_private(args: Mapping[str, Any], memory_dir: str) -> bool:
    folder = str(memory_dir or "").replace("/", "\\").rstrip("\\").lower()
    for value in args.values():
        text = str(value).replace("/", "\\").replace("\\\\", "\\").lower()
        if (folder and folder in text) or _APP_DATA.search(text):
            return True
    return False
