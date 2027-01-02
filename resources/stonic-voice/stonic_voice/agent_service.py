"""Agent ke dimagh ki jagah Pipecat ki pipeline mein.

    … sunna ──> user aggregator ──> [ClaudeAgentLLMService] ──> awaaz ──> speaker

Pipecat ke baqi dimagh (Anthropic, Gemini…) har jumle par ek request bhejte hain
aur jawab ke saath khatam ho jate hain. Ye dimagh (agent.py ka AgentBrain) poori
baat-cheet mein zinda rehta hai aur beech mein kaam bhi karta hai — is liye
yahan sirf teen kaam hain:

  1. User ka mukammal jumla dimagh ko dena — har jumla, ek hi dafa, tarteeb se
     (neeche "User ki baat dimagh tak"). Shor ne jawab kaata ho to dobara.
  2. Dimagh ke lafz awaaz tak pohnchana (wohi frames jo har Pipecat dimagh
     bhejta hai — captions aur awaaz ka baqi nizaam jaisa tha waisa chalta hai).
  3. User bol pare to dimagh ko batana, aur "ruk jao" par kaam rokna. Screen ke
     kaam ke beech user ka har jumla kaam ko wahin rokta hai aur foran usi
     dimagh ko jata hai (koi doosra agent jawab nahi deta).
  4. Baat-cheet ka ehsaas (floor.py): har jumle ke saath "moment" ka note,
     dimagh ke "chup" (`<quiet:…>`) ki khabar app ko, aur khamoshi mein Stonic
     ka apna moqa — har second ek nazar (`_watch_floor`).
"""

from __future__ import annotations

import asyncio
import time
from collections import deque
from typing import Any

from loguru import logger
from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    BotStoppedSpeakingFrame,
    CancelFrame,
    EndFrame,
    Frame,
    InterruptionFrame,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    StartFrame,
    UserStartedSpeakingFrame,
    UserStoppedSpeakingFrame,
)
from pipecat.processors.frame_processor import FrameDirection
from pipecat.services.llm_service import LLMService
from pipecat.services.settings import LLMSettings

from stonic_voice import host, recall
from stonic_voice.agent import CUT_IN, OVER_YOU, STOPPED_MID, AgentBrain, AgentConfig, jobs_running
from stonic_voice.bridge import AppChannel, ToolBridge
from stonic_voice.floor import Floor, Signals, read_signals
from stonic_voice.people import People, Speaker
from stonic_voice.phrases import is_backchannel, is_stop_request
from stonic_voice.screen import ScreenTools
from stonic_voice.server_prompt import cue_marker, is_opening_cue
from stonic_voice.turns import EMPTY_TURN_CUE
from stonic_voice.voice_id import Person

# ── User ki baat dimagh tak ─────────────────────────────────────────────────
#
# Asal log (21 Oct 2026, ek 12 minute ki baat-cheet): teen dafa user ka jumla
# app ki screen par likha gaya magar dimagh (Claude) tak pohncha hi nahi — Claude
# ki notebook mein us ka nishan tak nahi. Har dafa foran baad ek nayi baari shuru
# hui thi: jumle ka doosra tukra (Google ne ek jumla do hisson mein likha), ya
# Google ka bhatka kaccha likha. Nayi baari par Pipecat dimagh wale hisse ka chalta
# kaam aur us ki qatar mita deta hai (InterruptionFrame) — aur jumla pehle hi
# "dekha hua" gina ja chuka tha. Ab:
#   - jumle pipeline.py ke usi context se uthaye jate hain (`watch_context`),
#     bina kisi `await` ke — Pipecat ka mitana beech mein nahi aa sakta;
#   - dimagh ko dene ka kaam alag task mein (`_drain`), jise wo nahi kaat-ta;
#   - user phir bolne lage to jumla ruk jata hai aur us baari ke lafz saath jur
#     kar EK jumla jata hai (dimagh adhoori baat par jawab shuru nahi karta).
#
# Shor wali baari (khansi, kursi — VAD ne awaaz suni, Google ne koi lafz nahi
# likha) Stonic ka jawab kaat deti thi aur phir koi use dobara nahi chalata tha
# (asal log: pehla "Hello" ka jawab kata, Stonic tab tak chup jab tak user ne phir
# nahi poochha). Pipecat aisi baari ka nishan deta hai (turns.EMPTY_TURN_CUE);
# jawab user tak nahi pohncha tha to dimagh wohi jawab dobara deta hai.

# User bol raha ho to ruka hua jumla zyada se zyada itni der rukta hai.
HOLD_MAX_SECS = 10.0
# Baari khatam hone ke baad us ka apna jumla context mein aane ka waqt.
TURN_SETTLE_SECS = 0.05
# Kati hui baari: dimagh ka "ruk" (interrupt) natije tak itni der.
SETTLE_WAIT_SECS = 1.5
# Ek jumle ka jawab shor ki wajah se itni dafa dobara.
MAX_RETRIES = 2
TELL_AGAIN_QUIET_SECS = 1.5
TELL_AGAIN_MAX_SECS = 900
RECALL_KEEP_SECS = 180.0
EARLY_MIN_CHARS = 24
EARLY_STEP_CHARS = 30
EARLY_GAP_SECS = 0.8
EARLY_MAX_ASKS = 4
RECALL_COVERS = 0.8
RECALL_COVERS_SECS = 30.0
MAX_WAITING = 4
_WORD_EDGES = '.,!?؟۔।…"\'()[]:;-—'


def _words(text: str) -> list[str]:
    return [word for word in (part.strip(_WORD_EDGES).lower() for part in str(text or "").split()) if word]


def _covered(asked: str, text: str) -> bool:
    words = _words(text)
    if not words:
        return True
    have = set(_words(asked))
    return sum(1 for word in words if word in have) >= RECALL_COVERS * len(words)
# Raasta khulne ke ishare (user ki baat nahi) kabhi kisi jumle ke saath nahi jurte:
# config.is_opening_cue (salaam, wapsi, aur saanjhe waqt ke ishare — life.py).

# Poora jumla sirf "ruk jao" ho (aage peeche chand narm lafz chal sakte hain) to
# kaam foran rukta hai. Lambi baat jis mein "stop" aa jaye ("stop sign ki
# tasveer dhoondo") rokne ka hukm nahi — wo model ko jati hai aur wohi samajhta hai.
def _user_text(message: Any) -> str:
    content = message.get("content") if isinstance(message, dict) else None
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts = [str(part.get("text") or "") for part in content if isinstance(part, dict) and part.get("type") == "text"]
        return " ".join(part for part in parts if part).strip()
    return ""


class ClaudeAgentLLMService(LLMService):
    """Claude Agent SDK, Pipecat ke dimagh ki shakal mein."""

    def __init__(
        self,
        *,
        config: AgentConfig,
        channel: AppChannel,
        bridge: ToolBridge | None = None,
        screen: ScreenTools | None = None,
        floor: Floor | None = None,
        people: People | None = None,
        parent_pid: int = 0,
        **kwargs: Any,
    ) -> None:
        super().__init__(settings=LLMSettings(model=config.model), **kwargs)
        self._channel = channel
        self._bridge = bridge
        self._brain = AgentBrain(config, listener=self._on_brain, call_app=bridge.call if bridge else None, screen=screen, people=people)
        self._people = people
        self._waiting: deque[tuple[str, Speaker, float]] = deque()
        self._bot_talking = False
        self._loop: asyncio.AbstractEventLoop | None = None
        # User ki baatein (upar "User ki baat dimagh tak"): pipeline ka context, us
        # ke kitne paigham dekhe ja chuke, aur dimagh tak jane wali qatar —
        # ("line", jumla) ya ("empty", "") = shor wali baari.
        self._context: Any = None
        self._seen = 0
        self._inbox: deque[tuple[str, str]] = deque()
        self._handing: asyncio.Task[None] | None = None
        # User ki baari chal rahi hai (UserStartedSpeaking → UserStoppedSpeaking).
        self._user_turn = False
        self._turn_over = asyncio.Event()
        self._turn_over.set()
        # User ki aakhri baat jis ka jawab shor ne kaata ho to dobara diya jata hai.
        self._owed: str | None = None
        self._retries = 0
        self._asks: list[asyncio.Task[Any]] = []
        self._note: tuple[str, float] | None = None
        self._asked = ""
        self._asked_at = 0.0
        self._heard = ""
        self._early_asks = 0
        self._early_chars = 0
        self._boot: Any = None
        # Dimagh ka process uthane wala kaam — EK hi dafa (`start_brain`).
        self._brain_boot: asyncio.Task[None] | None = None
        # Is processor ke pipeline mein chalne (`start`) se pehle dimagh ke paigham
        # (notebook ka naam, uthne ki ghalti) yahan rukte hain aur `start` ke baad
        # usi tarteeb se app tak jate hain — dimagh connection judte hi uth sakta
        # hai, jab ke pipeline ka ye hissa abhi start na hua ho (paigham khoye to
        # notebook ka naam kho jata aur agli dafa chat resume nahi hoti).
        # None = chal raha hai, paigham seedhe.
        self._held: list[tuple[str, dict[str, Any]]] | None = []
        # Baat-cheet ka ehsaas (floor.py). None = band (settings.toml [floor]).
        self._floor = floor
        self._parent_pid = parent_pid  # app ka process: us ki window "Stonic ki apni", us ka mic "hamara"
        self._watch: Any = None
        self._telling: asyncio.Task[None] | None = None

    @property
    def brain(self) -> AgentBrain:
        return self._brain

    @property
    def floor(self) -> Floor | None:
        return self._floor

    @property
    def people(self) -> People | None:
        return self._people

    def watch_context(self, context: Any) -> None:
        """pipeline.py: user aggregator ka context — user ki har baat yahin se uthti hai."""
        self._context = context

    def start_brain(self) -> None:
        """Dimagh ka process uthao — EK dafa, jo pehle bulaye: app ka connection
        jurna (pipeline.py `on_client_connected`) ya pipeline mein is ki baari (`start`).

        Connection judne se PEHLE kabhi nahi: Windows par process ka uthna
        (CreateProcess + antivirus) engine ko lamha bhar rok sakta hai, aur us
        khidki mein Pipecat "connected" ki khabar kho deta hai (pipeline.py
        "Pipecat ka race"). Is ke paigham `_held` mein rukte hain jab tak ye
        processor chal na pare.
        """
        if self._brain_boot is None:
            self._brain_boot = asyncio.get_running_loop().create_task(self._brain.start(), name="stonic-agent-boot")

    async def start(self, frame: StartFrame) -> None:
        await super().start(frame)
        self._loop = asyncio.get_running_loop()
        if self._people is not None:
            self._people.on_change = self._who_changed
            self._people.on_met = self._met
            self._people.start()
        # Dimagh ke ruke paigham app tak; dimagh abhi na utha ho to ab (pehle jaisa).
        self._boot = self.create_task(self._go_live(), name="stonic-agent-live")
        if self._floor is not None:
            self._watch = self.create_task(self._watch_floor(), name="stonic-floor")

    async def _go_live(self) -> None:
        # Pehle wo paigham jo is se pehle aaye, tarteeb se. Is dauran naye aayen
        # to wo bhi isi qatar mein peeche lagte hain; qatar khali hote hi seedha.
        held = self._held
        while held:
            event, data = held.pop(0)
            await self._deliver(event, data)
        self._held = None
        self.start_brain()

    async def discard(self) -> None:
        """Session khatam ho rahi hai aur pipeline ka band hona is tak nahi pohncha
        (misal: connection judte hi pipeline giri): process band. Screen ke haath
        shared hain — kisi aur baat-cheet ka chalta kaam na ruke, is liye unhein
        nahi chhota. Aam baat-cheet ke baad (dimagh pehle hi band) kuch nahi karta."""
        if self._people is not None:
            self._people.close()
        if self._bridge is not None:
            self._bridge.close()
        if not self._brain.closed:
            await self._brain.stop(touch_hands=False)

    async def stop(self, frame: EndFrame) -> None:
        await super().stop(frame)
        await self._shutdown()

    async def cancel(self, frame: CancelFrame) -> None:
        await super().cancel(frame)
        await self._shutdown()

    async def _shutdown(self) -> None:
        watch, self._watch = self._watch, None
        if watch is not None:
            await self.cancel_task(watch)
        telling, self._telling = self._telling, None
        if telling is not None and not telling.done():
            telling.cancel()
        for asking in list(self._asks):
            if not asking.done():
                asking.cancel()
        self._asks.clear()
        handing, self._handing = self._handing, None
        self._inbox.clear()
        self._waiting.clear()
        if handing is not None and not handing.done():
            handing.cancel()
        if self._people is not None:
            self._people.close()
        if self._bridge is not None:
            self._bridge.close()
        await self._brain.stop()

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        if isinstance(frame, InterruptionFrame):
            # Pipecat abhi dimagh wale hisse ki qatar mitayega: jo jumla context mein
            # aa chuka (us ka frame shayad qatar mein tha) wo pehle apni qatar mein.
            self._kick()
        await super().process_frame(frame, direction)

        if isinstance(frame, LLMContextFrame):
            await self._on_context(frame)
            return
        if isinstance(frame, InterruptionFrame):
            await self._brain.barge_in()
        elif isinstance(frame, UserStartedSpeakingFrame):
            self._user_turn = True
            self._turn_over.clear()
            if self._floor is not None:
                self._floor.user_speaking(True)
            if self._people is not None:
                self._people.turn(True)
            self._brain.user_speaking(True)
        elif isinstance(frame, UserStoppedSpeakingFrame):
            self._user_turn = False
            self._turn_over.set()
            self._new_hearing()
            if self._floor is not None:
                self._floor.user_speaking(False)
            if self._people is not None:
                self._people.turn(False)
            self._brain.user_speaking(False)
            self._kick()
        elif isinstance(frame, (BotStartedSpeakingFrame, BotStoppedSpeakingFrame)):
            if self._floor is not None:
                # Awaaz speaker se nikalna shuru / band (transport upar ko bhi bhejta hai).
                # Khamoshi ki ghari Stonic ki awaaz rukne se chalti hai, lafz likhne se nahi.
                self._floor.bot_speaking(isinstance(frame, BotStartedSpeakingFrame))
            self._bot_talking = isinstance(frame, BotStartedSpeakingFrame)
            if not self._bot_talking and not self._user_turn:
                self._brain.own_heard()
            if self._others_turn():
                self._kick()
        await self.push_frame(frame, direction)

    async def _on_context(self, frame: LLMContextFrame) -> None:
        if frame.speculation:
            return  # adhoore jumle par andaze ka jawab: ye dimagh kaam karta hai, andaze par nahi chalta
        self._collect(frame.context)
        self._kick()
        handing = self._handing
        if handing is not None:
            # Pipecat ye intezar beech mein kaat sakta hai (nayi baari) — dimagh tak
            # pohnchane wala task phir bhi poora chalta hai.
            await asyncio.shield(handing)

    # ── User ki baat dimagh tak (upar "User ki baat dimagh tak") ────────────

    def _collect(self, context: Any = None) -> None:
        """Context ke naye paigham qatar mein — koi `await` nahi, is liye Pipecat beech mein nahi kaat sakta."""
        context = self._context if self._context is not None else context
        if context is None:
            return
        messages = context.get_messages()
        if len(messages) < self._seen:
            self._seen = max(0, len(messages) - 1)
        for message in messages[self._seen:]:
            if not isinstance(message, dict):
                continue
            role = message.get("role")
            if role == "user":
                text = _user_text(message)
                if text:
                    self._inbox.append(("line", text))
            elif role == "developer" and message.get("content") == EMPTY_TURN_CUE:
                self._inbox.append(("empty", ""))
        self._seen = len(messages)

    def _kick(self) -> None:
        """Naye paigham uthao; qatar mein kuch ho to use khali karne wala task chalao (ek hi)."""
        self._collect()
        if (self._inbox or self._others_turn()) and (self._handing is None or self._handing.done()):
            self._handing = asyncio.get_running_loop().create_task(self._drain(), name="stonic-agent-inbox")

    async def _drain(self) -> None:
        loop = asyncio.get_running_loop()
        held_since: float | None = None  # qatar ka pehla jumla kab se user ke bolne ki wajah se ruka hai
        while self._inbox:
            patient = held_since is None or loop.time() - held_since < HOLD_MAX_SECS
            if self._user_turn and patient:
                # User phir bol raha hai: ye jumla us ki baat ke saath jayega (ya akela, agar wo sirf shor tha).
                held_since = held_since if held_since is not None else loop.time()
                await self._wait_turn_end(HOLD_MAX_SECS - (loop.time() - held_since))
                continue
            kind, text = self._inbox.popleft()
            try:
                if kind == "empty":
                    if self._people is not None:
                        self._people.skip()
                    await self._answer_unheard()
                    continue
                # Lagataar jumle (ek hi baat ke tukre, user ke bolte hue ruke) = ek jumla.
                while not is_opening_cue(text) and self._inbox and self._inbox[0][0] == "line" and not is_opening_cue(self._inbox[0][1]):
                    text = f"{text} {self._inbox.popleft()[1]}"
                if await self._give(text, patient=patient):
                    held_since = None
                else:
                    held_since = held_since if held_since is not None else loop.time()
            except asyncio.CancelledError:
                raise
            except Exception as error:  # noqa: BLE001 — ek jumle ki ghalti agle ko na roke
                logger.warning(f"Agent: jumla dimagh ko dete hue ghalti — {type(error).__name__}: {error}")
        if self._others_turn():
            text, speaker, since = self._waiting.popleft()
            try:
                await self._give(text, patient=False, speaker=speaker, waited=time.monotonic() - since)
            except asyncio.CancelledError:
                raise
            except Exception as error:  # noqa: BLE001
                logger.warning(f"Agent: ruka hua jumla dimagh ko dete hue ghalti — {type(error).__name__}: {error}")

    async def _wait_turn_end(self, timeout: float) -> None:
        try:
            await asyncio.wait_for(self._turn_over.wait(), timeout=max(0.0, timeout))
        except asyncio.TimeoutError:
            logger.warning(f"Agent: user ki baari {HOLD_MAX_SECS:.0f} s mein khatam na hui — ruka hua jumla ab dimagh ko")
            return
        # Baari ka apna jumla (agar koi) context mein aa jaye, phir sab ek saath.
        await asyncio.sleep(TURN_SETTLE_SECS)
        self._collect()

    async def _give(
        self,
        text: str,
        *,
        patient: bool = True,
        speaker: Speaker | None = None,
        waited: float = 0.0,
    ) -> bool:
        """Ek mukammal jumla dimagh ko (zarurat ho to chalta kaam rok kar).

        False = nahi diya: note bante hue user phir bolne laga — jumla wapas qatar
        ke shuru mein, us ki baat ke saath jayega (`patient` = abhi rok sakte hain).
        """
        self._brain.user_speaking(False)
        note: dict[str, Any] | None = None
        # Jumla kaam ke beech aaya: dimagh ise "kisi aur se" samjhe to kaam jari rehta hai.
        mid_job = self._brain.doing_work
        if self._recall_line(text) and not self._asked_already(text):
            self._ask(text)
        moment = await self._moment(text)
        if self._user_turn and patient:
            self._inbox.appendleft(("line", text))
            return False
        voice: dict[str, Any] | None = None
        if self._people is not None and not is_opening_cue(text):
            speaker = speaker or self._people.settle(self._user_turn)
            if await self._set_aside(text, speaker):
                return True
            voice = await self._introduce(text, speaker, waited)
        if is_stop_request(text):
            self._brain.let_go()
        if self._brain.working and is_stop_request(text):
            logger.info("Agent: user ne rokne ko kaha — chalta kaam roka ja raha hai")
            if self._brain.on_screen:
                note = dict(STOPPED_MID)
            await self._brain.interrupt()
        elif is_stop_request(text) and self._brain.jobs:
            pass  # saamne kuch nahi chal raha: neeche wala note dimagh ko batata hai ke peeche kya chal raha hai
        elif self._brain.on_screen and not is_backchannel(text):
            logger.info("Agent: screen ke kaam ke beech user bola — kaam roka, jumla foran dimagh ko")
            await self._brain.interrupt()
            note = dict(CUT_IN)
        notes = [item for item in (voice, moment, note) if item]
        if is_stop_request(text) and self._brain.jobs:
            notes.append(jobs_running(self._brain.jobs))
        private = speaker is None or speaker.can_know
        others = {"stranger": not speaker.only_owner, "private": private} if speaker is not None else {}
        recall_note = self._take_note() if (private and self._recall_line(text)) else None
        await self._brain.say(
            text,
            notes=notes,
            mid_job=mid_job,
            recall=recall_note or "",
            **others,
        )
        self._owed, self._retries = text, 0
        return True

    def _others_turn(self) -> bool:
        return bool(
            self._waiting
            and not self._brain.working
            and not self._bot_talking
            and not self._user_turn
            and not self._inbox
        )

    async def _set_aside(self, text: str, speaker: Speaker) -> bool:
        people = self._people
        assert people is not None
        if (speaker.can_work and speaker.can_know) or is_stop_request(text) or not speaker.sure:
            return False
        if speaker.kind == "guest" and people.ignores_unknown:
            logger.info("Voices: naawaqif awaaz — user ki setting par nazar-andaz")
            await self._channel.send({**people.public(speaker), "ignored": True})
            return True
        asked_by = people.current.key if people.current is not None else "owner"
        if self._brain.doing_work and speaker.key != asked_by:
            await self._let_wait(text, speaker)
            return True
        return False

    async def _let_wait(self, text: str, speaker: Speaker) -> None:
        assert self._people is not None
        logger.info(f"Voices: {speaker.kind} ka jumla Stonic ke faarigh hone tak ruka")
        self._waiting.append((text, speaker, time.monotonic()))
        while len(self._waiting) > MAX_WAITING:
            self._waiting.popleft()
        await self._channel.send(self._people.public(speaker))

    async def aside(self, text: str) -> None:
        if self._people is None:
            return
        speaker = self._people.aside()
        if not await self._set_aside(text, speaker):
            await self._let_wait(text, speaker)
        self._kick()

    async def _introduce(self, text: str, speaker: Speaker, waited: float) -> dict[str, Any] | None:
        people = self._people
        assert people is not None
        before = people.current.key if people.current is not None else "owner"
        voice = people.note(speaker, waited)
        people.begin(speaker)
        await self._channel.send({**people.public(speaker), **({"waited": True} if waited else {})})
        if voice is not None and speaker.key != before and self._brain.mid_turn and not is_stop_request(text):
            await self._brain.interrupt()
        return voice

    def _who_changed(self, speaker: Speaker) -> None:
        loop, people = self._loop, self._people
        if loop is None or people is None or loop.is_closed():
            return
        logger.info(f"Voices: bolne wala der se pehchana gaya — {speaker.kind}")
        asyncio.run_coroutine_threadsafe(
            self._channel.send({**people.public(speaker), "revised": True}),
            loop,
        )

    def _met(self, number: int, person: Person) -> None:
        loop = self._loop
        if loop is not None and not loop.is_closed():
            asyncio.run_coroutine_threadsafe(
                self._channel.send({"type": "stonic-met", "number": number, "name": person.name}),
                loop,
            )

    def _recall_line(self, text: str) -> bool:
        if is_opening_cue(text) or is_backchannel(text) or is_stop_request(text):
            return False
        return recall.worth_asking(text) and not self._brain.mid_turn

    def hear(self, text: str, *, final: bool = False) -> None:
        part = " ".join(str(text or "").split())
        if not part:
            return
        said = f"{self._heard} {part}" if self._heard else part
        if final:
            self._heard = said
        if len(said) < EARLY_MIN_CHARS or self._early_asks >= EARLY_MAX_ASKS or not self._recall_line(said):
            return
        if self._early_asks and (len(said) - self._early_chars < EARLY_STEP_CHARS or time.monotonic() - self._asked_at < EARLY_GAP_SECS):
            return
        self._early_asks += 1
        self._early_chars = len(said)
        self._ask(said)

    def _new_hearing(self) -> None:
        self._heard = ""
        self._early_asks = 0
        self._early_chars = 0

    def _ask(self, text: str) -> None:
        asking = asyncio.get_running_loop().create_task(recall.ask(text), name="stonic-recall-ask")
        self._asks.append(asking)
        self._asked = text
        self._asked_at = time.monotonic()
        asking.add_done_callback(self._ask_done)

    def _asked_already(self, text: str) -> bool:
        return bool(self._asked and time.monotonic() - self._asked_at <= RECALL_COVERS_SECS and _covered(self._asked, text))

    def _ask_done(self, asking: asyncio.Task[Any]) -> None:
        if asking not in self._asks:
            return
        self._asks.remove(asking)
        if asking.cancelled() or asking.exception() is not None:
            return
        note = asking.result()
        if note:
            self._note = (note, time.monotonic())

    def _take_note(self) -> str | None:
        for asking in [item for item in self._asks if item.done()]:
            self._ask_done(asking)
        held, self._note = self._note, None
        if held is None:
            return None
        age = time.monotonic() - held[1]
        if age > RECALL_KEEP_SECS:
            return None
        logger.info(f"Recall: note jumle ke saath dimagh ko — {age * 1000:.0f} ms pehle mila")
        return held[0]

    async def _tell_again(self) -> None:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + TELL_AGAIN_MAX_SECS
        quiet_since = loop.time()
        while self._brain.untold and loop.time() < deadline:
            await asyncio.sleep(0.25)
            if self._user_turn or self._bot_talking or self._inbox or self._waiting or self._brain.working:
                quiet_since = loop.time()
            elif loop.time() - quiet_since >= TELL_AGAIN_QUIET_SECS:
                if await self._brain.tell_again():
                    logger.info("Agent: schedule ki baat dobara bhej di")
                return

    async def _answer_unheard(self) -> None:
        """Shor wali baari ne Stonic ko kaata: user ki aakhri baat ka jawab us tak nahi pohncha to dobara.

        Pipecat ye nishan tab hi deta hai jab baari ne Stonic ko beech mein kaata
        (soch raha tha ya bol raha tha). Dimagh ne us baat par chup rehna chuna
        tha, ya ab Stonic khud kuch keh raha tha (moqa / Awareness) — to kuch nahi.
        """
        line = self._owed
        if line is None or self._retries >= MAX_RETRIES:
            return
        # Dimagh ko "ruk" gaya tha: us ka natija (~0.1–0.3 s) aane tak.
        loop = asyncio.get_running_loop()
        deadline = loop.time() + SETTLE_WAIT_SECS
        while self._brain.working and loop.time() < deadline:
            await asyncio.sleep(0.1)
        if self._brain.working or self._user_turn:
            return  # jawab abhi aa raha hai, ya user phir bol raha hai (us ki baat aayegi)
        self._retries += 1
        logger.info("Agent: shor ne jawab kaata (koi lafz nahi) — user ki aakhri baat ka jawab dobara")
        await self._brain.retry(line)

    async def _moment(self, text: str) -> str:
        """Is jumle ka "moment" note (floor.py). Khali = baat-cheet ka ehsaas band, ya raasta khulne ka ishara."""
        if self._floor is None or is_opening_cue(text):
            return ""
        return self._floor.heard(await self._signals())

    async def _signals(self) -> Signals | None:
        """Saamne wali window + mic wali apps: chand millisecond, magar registry aur Windows API — event loop ko na roke."""
        try:
            return await asyncio.to_thread(read_signals, self._parent_pid)
        except Exception as error:  # noqa: BLE001 — signal na mile to bhi note / moqa banta hai
            logger.debug(f"Floor: PC ke signals nahi mile — {error}")
            return None

    # ── Khamoshi mein Stonic ka apna moqa ───────────────────────────────────

    async def _watch_floor(self) -> None:
        """Har second: Stonic ne kuch poocha aur jawab nahi aaya, ya us ki baat kat gayi?

        Moqa ho to dimagh se poochha jata hai (`AgentBrain.cue`) — bole ya chup
        rahe, faisla us ka. Ye loop kabhi khud kuch nahi bolta.
        """
        floor = self._floor
        assert floor is not None
        while True:
            await asyncio.sleep(1.0)
            try:
                self._kick()  # hifazat: koi jumla context mein reh gaya ho to dimagh tak
                cue = floor.due(busy=self._brain.working or bool(self._inbox))
                if cue is None:
                    continue
                cue = floor.with_signals(cue, await self._signals())
                logger.info("Floor: khamoshi mein moqa — dimagh se poochha ja raha hai (bole ya chup rahe)")
                if await self._brain.cue(cue):
                    self._owed = None  # ab Stonic khud bol raha hai — pichli baat ka hisaab band
                else:
                    floor.decided("quiet", "other")  # dimagh is lamhe masroof: moqa band, baad mein phir
            except asyncio.CancelledError:
                raise
            except Exception as error:  # noqa: BLE001 — ye nigrani baat-cheet ko kabhi na giraye
                logger.warning(f"Floor: nigrani mein ghalti — {type(error).__name__}: {error}")

    async def awareness_cue(self, text: str) -> bool:
        """Awareness (app) ne tay kiya ke Stonic ko khud pehle bolna hai: wohi
        `[STONIC_AWARENESS]` ishara jo Standard voice ko jata hai.

        Floor ke moqe jaisa: dimagh apne lafzon mein kehta hai, koi tool nahi
        (CUE_TOOLS). False = dimagh is waqt kaam mein hai — Awareness thori der
        baad dobara koshish karti hai (ya baat chhor deti hai).
        """
        if self._inbox:
            logger.info("Awareness: Stonic ki apni baat abhi nahi — user ka jumla dimagh tak ja raha hai")
            return False
        if self._floor is not None:
            self._floor.initiative()
        sent = await self._brain.cue(text)
        if sent:
            self._owed = None
        logger.info(f"Awareness: Stonic ki apni baat dimagh ko {'di gayi' if sent else 'nahi di ja saki (dimagh masroof)'}")
        return sent

    async def _on_floor(self, data: dict[str, Any]) -> None:
        """Dimagh ka faisla: suni hui baat (ya khamoshi ka moqa) par bola, ya chup raha."""
        kind = str(data.get("decision") or "")
        why = str(data.get("why") or "")
        if self._floor is not None:
            self._floor.decided(kind, why)
        if kind == "quiet" and not data.get("cue"):
            self._owed = None  # dimagh ne soch kar chup rehna chuna — shor ke baad dobara jawab nahi
            # App ki screen "soch raha hai" par na atke, aur ye jumla user ki baat
            # ke taur par yaadash / chat mein na likha jaye (doosron ki baatein).
            await self._channel.send({"type": "stonic-floor", "state": "quiet", "why": why})

    # ── Dimagh ke paigham ───────────────────────────────────────────────────

    async def _on_brain(self, event: str, data: dict[str, Any]) -> None:
        held = self._held
        if held is not None:
            held.append((event, data))  # pipeline abhi nahi chali (ya ruke paigham ja rahe hain): qatar mein
            return
        await self._deliver(event, data)

    async def _deliver(self, event: str, data: dict[str, Any]) -> None:
        if event == "text":
            if self._floor is not None:
                self._floor.stonic_text(data["text"])
            await self._push_llm_text(data["text"])
        elif event == "reply_start":
            if self._floor is not None:
                self._floor.reply_started()
            await self.push_frame(LLMFullResponseStartFrame())
        elif event == "floor":
            await self._on_floor(data)
        elif event == "reply_end":
            await self.push_frame(LLMFullResponseEndFrame())
        elif event == "tool_start":
            # `args`: app ki chat mein tool ka "Input" (agent.py tool_args — chhota kiya hua).
            await self._channel.send({
                "type": "stonic-activity", "state": "working", "id": data["id"], "tool": data["tool"], "label": data["label"],
                "args": data.get("args"),
            })
        elif event == "tool_draft":
            await self._channel.send({
                "type": "stonic-activity", "state": "drafting", "id": data["id"], "tool": data["tool"], "label": data["label"],
            })
        elif event == "tool_drop":
            await self._channel.send({"type": "stonic-activity", "state": "dropped", "id": data["id"]})
        elif event == "tool_end":
            # `output` / `ms`: chat mein tool ka "Output" aur kitni der laga.
            await self._channel.send({
                "type": "stonic-activity", "state": "step_done", "id": data["id"], "ok": data["ok"],
                "output": data.get("output", ""), "ms": data.get("ms"),
            })
        elif event == "thinking_start":
            await self._channel.send({"type": "stonic-thinking", "start": True})
        elif event == "thinking":
            # Model ki soch — boli nahi jati, sirf app ki chat mein dikhti hai.
            await self._channel.send({"type": "stonic-thinking", "text": data["text"]})
        elif event == "context":
            # Chat ki lambai (app ka ring, 70% par nazar aata hai) aur compact ka haal — agent.py `_tell_context`.
            await self._channel.send({
                "type": "stonic-context", "used": data.get("used", 0), "limit": data.get("limit", 0),
                "window": data.get("window", 0), "compacting": bool(data.get("compacting")), "compacted": bool(data.get("compacted")),
                "summarized": bool(data.get("summarized")), "compact_failed": bool(data.get("compact_failed")),
            })
        elif event == "caught_up":
            await self._channel.send({"type": "stonic-caught-up", "through": float(data.get("through") or 0), "lines": int(data.get("lines") or 0)})
        elif event == "untold":
            if self._telling is None or self._telling.done():
                self._telling = asyncio.get_running_loop().create_task(self._tell_again(), name="stonic-tell-again")
        elif event == "session":
            # Is chat ki notebook (SDK session): app chat ke saath yaad rakhti hai, agli dafa resume.
            await self._channel.send({"type": "stonic-agent-session", "id": data["id"], "resumed": bool(data.get("resumed"))})
        elif event == "life":
            # Naam khud chunne wale kirdar (Soulmate) ne apna naam chuna (life.py): app ise kirdar ka
            # naam bana leti hai (soul-config savePersona) — wake word, card, sab jagah.
            await self._channel.send({"type": "stonic-life", "character": data.get("character", ""), "name": data.get("name", "")})
        elif event in ("job_start", "job_end"):
            # Chat mein ek line: kaunsa kaam peeche gaya / khatam hua.
            await self._channel.send({
                "type": "stonic-job", "event": "start" if event == "job_start" else "end",
                "id": data.get("id", ""), "label": data.get("label", ""), "status": data.get("status", "running"),
            })
            # Peeche chalte kaam: screen par ek chhoti line, taake pata rahe ke kuch chal raha hai.
            jobs = self._brain.jobs
            await self._channel.send({"type": "stonic-activity", "state": "background", "count": len(jobs), "label": jobs[-1] if jobs else ""})
        elif event == "run":
            # Kaam ka hisaab (sirf ginti + tool ke naam, agent.py `_run_end`): app ke main
            # process tak stdout se — wahan se admin ke Product Insights (telemetry.js).
            host.emit("run", **data)
        elif event == "turn_end":
            await self._channel.send({"type": "stonic-activity", "state": "idle", "aborted": data["aborted"], "steps": data["steps"]})
            if self._others_turn():
                self._kick()
        elif event == "error":
            detail = str(data.get("detail") or "agent error")
            if data.get("fatal"):
                # Dimagh ka process hi nahi raha: baat-cheet aage nahi chal sakti.
                detail = f"stonic:engine_agent_failed: {detail}"
            await self.push_error(error_msg=detail)
