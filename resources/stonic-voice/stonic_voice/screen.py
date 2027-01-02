"""Screen ke haath, dimagh ke tools ki shakal mein.

Beta ka dimagh (agent.py — Claude) screen par wohi karta hai jo PowerShell ke
saath karta hai: khud. Koi doosra agent nahi jise kaam "diya" jaye — jo awaaz
baat kar rahi hai wohi screen dekhti hai, wohi click karti hai, aur beech mein
bolti bhi rehti hai. Ye file us ke haath (hands.py) ko tools banati hai.

Nishana teen tarah lagta hai (`aim`):

    claude   Claude tasveer dekh kar pixel khud batata hai (`coordinate`).
    grid     Wohi, magar jagah tasveer par 0–1000 ke jaal mein — muft Gemini key
             wala dimagh (gemini_relay.py). Gemini isi shakal par sikhaya gaya hai.
    uitars   Claude cheez ko lafzon mein batata hai (`target`), aur UI-TARS —
             ek chhota model jo sirf isi kaam par sikhaya gaya hai — us ki
             jagah dhoondta hai (aim.py). Dimagh ek hi rehta hai; UI-TARS sirf
             us ki nishane wali aankh hai.

Tools ke naam aur arguments wohi hain jo Anthropic ke computer tool ke hain
(screenshot, left_click, type, key, scroll, zoom…): Claude inhi par sikhaya
gaya hai.

Ek qadam mein kai kaam: dimagh ek hi jawab mein click, type aur Enter bhej
sakta hai. Tasveer sirf aakhri kaam ke saath wapas jati hai — beech wale kaam
ruke baghair chalte hain aur har kaam ke baad "ab screen dekho" ka alag chakkar
nahi lagta.

Rokna: user mouse hilaye to agla kaam nahi hota aur dimagh ko bataya jata hai
ke control user ne le liya; Stop / "ruk jao" / Esc chalta kaam wahin rok dete hain.
User bolna shuru kare to haath thehar jate hain (us ka jumla kaam badal sakta hai).
"""

from __future__ import annotations

import asyncio
import functools
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

from claude_agent_sdk import tool
from loguru import logger

from stonic_voice import host
from stonic_voice.aim import AimError, Aimer
from stonic_voice.config import ScreenLimits
from stonic_voice.hands import (
    MAX_KEY_REPEAT,
    MAX_SCROLL,
    MAX_WAIT_SECS,
    Area,
    Hands,
    HandsError,
    HandsStopped,
    Monitor,
    mouse_taken,
    Shot,
    UserTookMouse,
    modifier_keys,
    parse_keys,
    to_fraction,
    where_is,
)

SERVER = "computer"
PREFIX = f"mcp__{SERVER}__"
AIMS = ("claude", "uitars", "grid")
# "grid" par har jagah is jaal mein: [0, 0] tasveer ka upar-baayan kona, [GRID, GRID] neeche-daayan.
GRID = 1000

# tool -> (mouse ka button, kitni dafa, screen par dikhne wala lafz)
CLICKS: dict[str, tuple[str, int, str]] = {
    "left_click": ("left", 1, "Clicking"),
    "right_click": ("right", 1, "Right-clicking"),
    "double_click": ("left", 2, "Double-clicking"),
    "triple_click": ("left", 3, "Selecting"),
}
_LOOKS = ("screenshot", "zoom")
LOOKS = frozenset(f"{PREFIX}{name}" for name in _LOOKS)

SAY_FIRST = (
    " They are listening and have heard nothing since they spoke: "
    "say one short line out loud about what you are doing before you act on this."
)

class _NotLooked(HandsError):
    """Is jawab mein dimagh ne screen dekhi hi nahi aur pixel de diya (pichhli baar ki yaad se)."""


NOT_LOOKED = (
    "NOT DONE: you have not looked at the screen since they last spoke, and it may have changed. "
    "This is the screen right now — take the position from this picture and send the action again."
)
TOOK_MOUSE = (
    "NOT DONE: they moved the mouse themselves, so the controls are theirs again. Leave the screen alone now. "
    "Tell them in one short line where you stopped, and carry on only when they ask."
)
SCREENS_CHANGED = (
    "NOT DONE: the screens changed since your last look (one was connected, removed or rearranged). "
    "This is the screen right now — take the position from this picture and send the action again."
)
MOUSE_TAKEN = (
    "ARIAL's other screen agent is using the mouse and keyboard right now (a task given from chat or from the phone), "
    "and two cannot drive at once. Tell them, and try again once that task has finished."
)
NOT_EXECUTED = "Not executed: an earlier screen action in this step did not go through."
STOPPED = "Stopped."
# User lagatar bolta rahe (ya mic shor ko awaaz samjhe) to bhi haath is se zyada nahi thehrte.
HOLD_MAX_SECS = 20.0
ALL_SCREENS = "all"
MAX_SCREENS_AT_ONCE = 6


@dataclass(frozen=True)
class Look:
    width: int
    height: int
    screen: int = 0
    area: Area | None = None


@dataclass(frozen=True)
class Spot:
    fx: float
    fy: float
    look: Look

    @property
    def fraction(self) -> tuple[float, float]:
        return (self.fx, self.fy)


class _ScreensChanged(HandsError):
    """Pichhle screenshot ke baad monitors badal gaye."""


class TurnView(Protocol):
    """Dimagh ke chalte jawab ka wo hissa jo yahan chahiye (agent.py AgentBrain)."""

    def current_tool_id(self) -> str | None: ...
    def message_seq(self) -> int: ...
    def later_tool_names(self, tool_id: str | None) -> list[str] | None: ...
    def owes_line(self) -> bool: ...

    def current_tool_id(self) -> str | None: ...
    def message_seq(self) -> int: ...
    def later_tool_names(self, tool_id: str | None) -> list[str] | None: ...


def _clip(text: Any, limit: int) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def label_for(name: str, args: dict[str, Any]) -> str:
    """"Abhi kya ho raha hai" — screen ke liye ek chhoti line. Likhi jane wali tehreer nahi dikhti."""
    short = name[len(PREFIX):] if name.startswith(PREFIX) else name
    target = _clip(args.get("target") or args.get("start_target") or "", 48)
    if short == "screenshot":
        return "Looking at the screen"
    if short == "zoom":
        return "Looking closer"
    if short in CLICKS:
        return f"{CLICKS[short][2]} {target}".strip()
    if short == "mouse_move":
        return f"Pointing at {target}".strip() if target else "Moving the pointer"
    if short == "left_click_drag":
        return f"Dragging {target}".strip()
    if short == "scroll":
        return f"Scrolling {_clip(args.get('scroll_direction') or 'down', 8)}"
    if short == "type":
        return "Typing"
    if short == "key":
        return f"Pressing {_clip(args.get('text') or '', 30)}".strip()
    if short == "wait":
        return "Waiting for the screen"
    return short.replace("_", " ").capitalize()


# ── Tools ka naqsha ──────────────────────────────────────────────────────────

_HELD = {"type": "string", "description": "Keys to hold meanwhile: shift, ctrl, alt or win (join with +)."}
_PIXEL = {"type": "array", "items": {"type": "integer"}, "minItems": 2, "maxItems": 2}
_ON_SCREEN = {"type": "integer", "minimum": 1, "description": "Only when several screens are in use: screen number from the latest screenshot."}
_WHICH_SCREENS = {"type": "string", "description": 'Optional, only when several screens exist: screen number like "2", several like "1,2", or "all".'}


def _object(properties: dict[str, Any], required: list[str]) -> dict[str, Any]:
    return {"type": "object", "properties": properties, "required": required}


def tool_specs(aim: str) -> list[tuple[str, str, dict[str, Any]]]:
    """(naam, kaam, arguments) — chune hue nishane ke mutabiq."""
    pointing = aim in ("claude", "grid")
    # Jagah ki zubaan: Claude pixel, Gemini 0–1000 ka jaal.
    unit = f"on the 0-{GRID} grid over the latest screenshot" if aim == "grid" else "in pixels of the latest screenshot"
    if pointing:
        where = {"coordinate": {**_PIXEL, "description": f"[x, y] {unit}."}}
        what = {"type": "string", "description": 'What it is, in a few words ("Save button").'}
        need = ["coordinate", "target"]
        start = {
            "start_coordinate": {**_PIXEL, "description": f"[x, y] where the drag begins, {unit}."},
            "start_monitor": dict(_ON_SCREEN),
        }
        start_need = ["start_coordinate"]
    else:
        where = {}
        what = {
            "type": "string",
            "description": (
                "The one element, described so that it cannot be mistaken: what it is, its label or icon, and where it sits "
                '("the blue Save button at the bottom right of the Save As dialog"). A pointing model finds it from these words alone.'
            ),
        }
        need = ["target"]
        start = {
            "start_target": {"type": "string", "description": "The element where the drag begins, described the same way."},
            "start_monitor": dict(_ON_SCREEN),
        }
        start_need = ["start_target"]

    spot = {**where, "target": what, "monitor": _ON_SCREEN}
    specs: list[tuple[str, str, dict[str, Any]]] = [
        (
            "screenshot",
            "See the screen as it is right now."
            + (f" Positions you give to the other screen tools are on a 0-{GRID} grid over this picture ([0, 0] top-left, [{GRID}, {GRID}] bottom-right)."
               if aim == "grid" else " Positions you give to the other screen tools are pixels in this picture." if pointing else ""),
            _object({"monitor": _WHICH_SCREENS}, []),
        ),
        (
            "zoom",
            "See one part of the screen enlarged, to read small text or tell icons apart.",
            _object({"region": {"type": "array", "items": {"type": "integer"}, "minItems": 4, "maxItems": 4,
                                "description": f"[x0, y0, x1, y1]: two opposite corners, {unit}."},
                     "monitor": _ON_SCREEN}, ["region"]),
        ),
        ("left_click", "Click something with the left mouse button.", _object({**spot, "text": _HELD}, need)),
        ("double_click", "Double-click something (open a file or folder, select a word).", _object({**spot, "text": _HELD}, need)),
        ("right_click", "Right-click something to open its menu.", _object({**spot, "text": _HELD}, need)),
        ("triple_click", "Triple-click something to select the whole line or paragraph.", _object({**spot, "text": _HELD}, need)),
        ("mouse_move", "Move the pointer onto something without clicking (to reveal a tooltip or a hover menu).", _object(spot, need)),
        (
            "left_click_drag",
            "Press the left button on one thing, drag it to another and release.",
            _object({**start, **spot, "text": _HELD}, [*start_need, *need]),
        ),
        (
            "scroll",
            "Turn the mouse wheel. Name a place to scroll one particular list or panel.",
            _object({
                "scroll_direction": {"type": "string", "enum": ["up", "down", "left", "right"]},
                "scroll_amount": {"type": "integer", "minimum": 1, "maximum": MAX_SCROLL, "description": "Wheel notches. 3 is about a third of a page."},
                **spot,
                "text": _HELD,
            }, ["scroll_direction"]),
        ),
        (
            "type",
            "Type text where the cursor is, in any language. Click the field first. A new line in the text presses Enter.",
            _object({"text": {"type": "string"}}, ["text"]),
        ),
        (
            "key",
            'Press a key or a shortcut: "Return", "Escape", "ctrl+s", "alt+Tab", "win". Separate several presses with spaces ("Down Down Return").',
            _object({"text": {"type": "string"}, "repeat": {"type": "integer", "minimum": 1, "maximum": MAX_KEY_REPEAT}}, ["text"]),
        ),
        (
            "wait",
            "Wait while the screen finishes something (an app opening, a page loading), then see it.",
            _object({"duration": {"type": "number", "minimum": 0.2, "maximum": MAX_WAIT_SECS, "description": "Seconds."}}, ["duration"]),
        ),
    ]
    return specs


def tool_names(aim: str) -> list[str]:
    return [name for name, _description, _schema in tool_specs(aim)]


# ── Haath + nishana + dimagh ka jor ──────────────────────────────────────────


class ScreenTools:
    """Ek baat-cheet ke screen wale tools."""

    def __init__(
        self,
        *,
        aim: str,
        hands: Hands,
        limits: ScreenLimits,
        aimer: Aimer | None = None,
        max_steps: int = 0,
        emit: Callable[..., None] = host.emit,
    ) -> None:
        if aim not in AIMS:
            raise ValueError(f"aim '{aim}' — {', '.join(AIMS)} mein se ek")
        self.aim = aim
        self._hands = hands
        self._aimer = aimer
        self._limits = limits
        self._max_steps = max_steps
        self._emit = emit
        self._turn: TurnView | None = None
        # Aakhri tasveeron ka hisaab: screen number -> Look (naap aur monitor area).
        self._looks: dict[int, Look] = {}
        self._focus: int | None = None
        self._wide_looks = 0
        self._told_area: Area | None = None
        self._active = False          # is jawab mein screen ka kaam shuru ho chuka
        self._step = 0
        self._task = ""
        self._halt = False            # user ne mouse le liya: jab tak wo na bole, screen nahi chherni
        self._broken_seq: int | None = None  # is jawab ka koi kaam nakaam hua: us ke baqi kaam nahi chalte
        self._epoch = 0               # har "roko" par badalta hai
        self._settle_at = 0.0
        self._hold_until = 0.0        # user bol raha hai: is waqt tak naya click / tehreer nahi

    # ── Dimagh ki taraf se ──────────────────────────────────────────────────

    def bind(self, turn: TurnView) -> None:
        self._turn = turn

    def sdk_tools(self) -> list[Any]:
        return [self._sdk_tool(name, description, schema) for name, description, schema in tool_specs(self.aim)]

    def _sdk_tool(self, name: str, description: str, schema: dict[str, Any]) -> Any:
        async def handler(args: dict[str, Any]) -> dict[str, Any]:
            return await self.call(name, dict(args or {}))

        return tool(name, description, schema)(handler)

    def user_spoke(self, text: str = "") -> None:
        """User bola: mouse wala taala khula, aur ye jumla HUD par "kaam" ke taur par dikhta hai."""
        self._halt = False
        if text.strip():
            self._task = _clip(text, 200)

    def user_speaking(self, speaking: bool) -> None:
        """User bolna shuru kare to haath thehar jate hain, jaise insaan baat sunne ko rukta hai.

        Wo jo keh raha hai wo kaam rok ya badal sakta hai — is liye us ka jumla
        poora hone tak koi naya click ya tehreer nahi. Jumla pohnchte hi (agent_service.py)
        kaam ya to wahin kat jata hai, ya (sirf "hmm / theek" ho to) haath khud chal parte hain.
        """
        now = time.monotonic()
        if speaking:
            self._hold_until = now + HOLD_MAX_SECS
        else:
            self._hold_until = min(self._hold_until, now + self._limits.hold_after_ms / 1000)

    def stop(self) -> None:
        """Chalta kaam roko (Stop, "ruk jao", Esc)."""
        self._epoch += 1
        self._hands.cancel()

    def turn_ended(self, aborted: bool, unfinished: str = "") -> None:
        if self._active:
            status = "stopped" if aborted else ("interrupted" if self._halt else (unfinished or "done"))
            self._notify("end", status=status, steps=self._step)
        self._active = False
        self._step = 0
        self._looks = {}
        self._focus = None
        self._wide_looks = 0
        self._told_area = None
        self._broken_seq = None

    async def close(self, *, cancel_hands: bool = True) -> None:
        """`cancel_hands=False`: haath (sab baat-cheeton ke shared) ko mat roko —
        sirf is ki apni ginti band. Us dimagh ke liye jis ne kabhi kaam shuru hi nahi kiya."""
        if cancel_hands:
            self.stop()
        else:
            self._epoch += 1
        self.turn_ended(aborted=True)
        if self._aimer is not None:
            await self._aimer.close()

    # ── App ko khabar (HUD, glow, Stonic ki window ka hatna) ────────────────

    def _notify(self, phase: str, **fields: Any) -> None:
        try:
            self._emit("screen", phase=phase, **fields)
        except Exception as error:  # noqa: BLE001 — khabar na pohnche to bhi kaam chalta hai
            logger.debug(f"Screen ki khabar '{phase}' nahi gayi: {error}")

    # ── Nataij ──────────────────────────────────────────────────────────────

    @staticmethod
    def _result(text: str, shots: list[tuple[str, Shot]] | None = None, *, error: bool = False) -> dict[str, Any]:
        content: list[dict[str, Any]] = [{"type": "text", "text": text}]
        for label, shot in (shots or []):
            if label:
                content.append({"type": "text", "text": label})
            content.append({"type": "image", "data": shot.b64(), "mimeType": shot.mime})
        return {"content": content, "is_error": error}

    @staticmethod
    def _ok(text: str, shot: Shot | None = None) -> dict[str, Any]:
        return ScreenTools._result(text, [("", shot)] if shot is not None else None, error=False)

    @staticmethod
    def _fail(text: str, shot: Shot | None = None) -> dict[str, Any]:
        return ScreenTools._result(text, [("", shot)] if shot is not None else None, error=True)

    def _check(self, epoch: int) -> None:
        if epoch != self._epoch:
            raise HandsStopped(STOPPED)

    def _acted(self) -> None:
        self._settle_at = time.monotonic() + self._limits.settle_ms / 1000

    def _owed(self) -> str:
        return SAY_FIRST if (self._turn is not None and self._turn.owes_line()) else ""

    async def _settled(self) -> None:
        remaining = self._settle_at - time.monotonic()
        if remaining > 0:
            await asyncio.sleep(remaining)

    def _is_last(self, tool_id: str | None) -> bool:
        """Ye is jawab ka aakhri screen wala kaam hai? Pata na chale to "haan" (tasveer bhej do)."""
        later = self._turn.later_tool_names(tool_id) if self._turn is not None else None
        if later is None:
            return True
        return not any(name.startswith(PREFIX) for name in later)

    # ── Ek tool call ────────────────────────────────────────────────────────

    async def call(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        tool_id = self._turn.current_tool_id() if self._turn is not None else None
        seq = self._turn.message_seq() if self._turn is not None else 0
        epoch = self._epoch
        if not self._hands.available:
            return self._fail("Screen control works on Windows only.")
        if self._halt:
            return self._fail(TOOK_MOUSE)
        if self._broken_seq is not None and self._broken_seq == seq:
            return self._fail(NOT_EXECUTED)
        try:
            await self._begin(epoch)
            self._step += 1
            self._notify("step", step=self._step, label=label_for(name, args))
            if name == "screenshot":
                text, shots = await self._look_at(args.get("monitor"), epoch)
                return self._result(text + self._owed(), shots)
            if name == "zoom":
                shot = await self._zoom(args, epoch)
                return self._ok("That part of the screen, enlarged. Positions for the other tools still come from the full screenshot." + self._owed(), shot)
            done = await self._act(name, args, epoch)
            self._acted()
            if not self._is_last(tool_id):
                await asyncio.sleep(self._limits.between_ms / 1000)
                return self._ok(done)
            text, shots = await self._look_at(None, epoch, after=done)
            return self._result(text, shots)
        except UserTookMouse:
            self._halt = True
            self._broken_seq = seq
            logger.info("Screen: user ne mouse le liya — kaam ruka")
            return self._fail(TOOK_MOUSE)
        except HandsStopped:
            logger.info(f"Screen: {name} roka gaya")
            return self._fail(STOPPED)
        except (_NotLooked, _ScreensChanged) as error:
            self._broken_seq = seq
            changed = isinstance(error, _ScreensChanged)
            logger.info(f"Screen: {name} — {'screens badal gayin' if changed else 'dekhe baghair pixel aaya'}; taaza tasveer wapas")
            if changed:
                self._focus = None
            try:
                text, shots = await self._look_at(None, epoch)
            except HandsError:
                return self._fail(STOPPED)
            extra = "" if text.startswith("The screen right now") else f" {text}"
            return self._result((SCREENS_CHANGED if changed else NOT_LOOKED) + extra, shots, error=True)
        except AimError as error:
            self._broken_seq = seq
            logger.warning(f"Screen: nishana na laga ({error.kind}) — {error}")
            return self._fail(f"NOT DONE: {error}")
        except HandsError as error:
            self._broken_seq = seq
            logger.info(f"Screen: {name} nahi hua — {error}")
            return self._fail(f"NOT DONE: {error}")
        except Exception as error:  # noqa: BLE001 — haath ki koi bhi ghalti dimagh ko saaf lafzon mein mile
            self._broken_seq = seq
            logger.exception(f"Screen: {name} gir gaya")
            return self._fail(f"NOT DONE: {name} failed ({type(error).__name__}: {error}).")

    async def _begin(self, epoch: int) -> None:
        # Pichhla "roko" yahan saaf hota hai — haathon ke apne thread par, taake
        # jo kaam abhi ruk raha hai wo pehle poora ruk le.
        await self._hands.run(self._hands.resume)
        self._check(epoch)
        if self._active:
            return
        self._active = True
        self._step = 0
        await self._hands.run(self._hands.forget_cursor)
        self._notify("start", task=self._task, max_steps=self._max_steps, aim="claude" if self.aim == "grid" else self.aim)
        self._check(epoch)

    async def _screens(self) -> tuple[list[Monitor], list[Monitor]]:
        try:
            monitors = list(await self._hands.run(self._hands.monitors))
        except Exception as error:  # noqa: BLE001
            logger.debug(f"Screen: screens nahi gini gayin — {error}")
            return [], []
        if self._limits.screens == "main":
            return monitors, [m for m in monitors if m.primary][:1]
        return monitors, monitors

    @staticmethod
    def _name(monitor: Monitor, main: Monitor | None) -> str:
        return f"Screen {monitor.number} ({where_is(monitor, main)})"

    def _choose(self, value: Any, monitors: list[Monitor], allowed: list[Monitor]) -> list[Monitor]:
        text = str(value if value is not None else "").strip().lower()
        if text in ("", "0", "none", "current", "default"):
            return []
        if text in (ALL_SCREENS, "every", "both", "*"):
            if len(allowed) > MAX_SCREENS_AT_ONCE:
                raise HandsError(f'There are {len(allowed)} screens; look at up to {MAX_SCREENS_AT_ONCE} at once, named like "1,2".')
            return list(allowed)
        numbers = list(dict.fromkeys(int(n) for n in re.findall(r"\d+", text)))
        if not numbers:
            raise HandsError('monitor must be a screen number like "2", several like "1,3", or "all".')
        known = {m.number: m for m in monitors}
        open_to = {m.number for m in allowed}
        chosen: list[Monitor] = []
        for number in numbers:
            if number not in known:
                raise HandsError(f"There is no screen {number}. {self._layout(monitors)}")
            if number not in open_to:
                raise HandsError(
                    f"They have allowed ARIAL to see only their main screen, so screen {number} stays private. "
                    "Work on the main screen, or ask them to move the window there."
                )
            chosen.append(known[number])
        if len(chosen) > MAX_SCREENS_AT_ONCE:
            raise HandsError(f"Look at up to {MAX_SCREENS_AT_ONCE} screens at once.")
        return chosen

    @staticmethod
    def _layout(monitors: list[Monitor]) -> str:
        main = next((m for m in monitors if m.primary), None)
        parts = [f"{m.number} ({where_is(m, main)})" for m in monitors]
        return f"This computer has {len(monitors)} screens: {', '.join(parts)}."

    async def _default_screen(self, allowed: list[Monitor]) -> Monitor | None:
        if not allowed:
            return None
        by_number = {m.number: m for m in allowed}
        if self._focus in by_number:
            return by_number[self._focus]
        try:
            active = await self._hands.run(self._hands.active_monitor, allowed)
        except Exception:  # noqa: BLE001
            active = None
        if active is not None and active.number in by_number:
            return by_number[active.number]
        return next((m for m in allowed if m.primary), allowed[0])

    async def _map_line(self, monitors: list[Monitor], allowed: list[Monitor], shown: list[Monitor]) -> str:
        shown_nums = {m.number for m in shown}
        others = [m for m in allowed if m.number not in shown_nums]
        hidden = len(monitors) - len(allowed)
        if not others:
            return " The other screens are private: they allow ARIAL to see only the main screen." if hidden else ""
        try:
            windows = await self._hands.run(self._hands.window_map, monitors)
        except Exception:  # noqa: BLE001
            windows = {}
        main = next((m for m in monitors if m.primary), None)
        parts: list[str] = []
        for monitor in others:
            names = windows.get(monitor.number) or []
            parts.append(f"{monitor.number} ({where_is(monitor, main)}): {'; '.join(names) if names else 'no app window listed'}")
        line = f" Other screens — {' | '.join(parts)}."
        if hidden:
            line += " Any further screens are private."
        return line

    async def _capture(self, monitor: Monitor | None, epoch: int, max_dim: int | None = None, multiple: int = 1) -> tuple[Look, Shot]:
        await self._settled()
        self._check(epoch)
        area = monitor.area if monitor is not None else None
        limit = max_dim or self._limits.max_dim
        if area is None:
            shot = await self._hands.run(self._hands.capture, limit, self._limits.jpeg_quality, multiple)
        else:
            shot = await self._hands.run(self._hands.capture, limit, self._limits.jpeg_quality, multiple, area)
        return Look(shot.width, shot.height, monitor.number if monitor is not None else 0, area), shot

    async def _look(self, epoch: int) -> Shot:
        _text, shots = await self._look_at(None, epoch)
        return shots[0][1]

    async def _look_at(self, which: Any, epoch: int, *, after: str = "") -> tuple[str, list[tuple[str, Shot]]]:
        monitors, allowed = await self._screens()
        chosen = [] if after else self._choose(which, monitors, allowed)
        if not chosen:
            default = await self._default_screen(allowed)
            chosen = [default] if default is not None else []
        if len(chosen) > 1:
            if self._wide_looks >= self._limits.max_wide_looks:
                raise HandsError(
                    f"You have already looked at several screens at once {self._wide_looks} times for this request. "
                    'Look at one screen at a time now (monitor: "2").'
                )
            self._wide_looks += 1
        main = next((m for m in monitors if m.primary), None)
        if len(chosen) <= 1:
            monitor = chosen[0] if chosen else None
            look, shot = await self._capture(monitor, epoch)
            self._looks = {look.screen: look}
            self._focus = look.screen
            self._tell_area(look)
            many = len(monitors) > 1 and monitor is not None
            if self.aim == "grid":
                where = f"The screen right now. Give positions on the 0-{GRID} grid over this picture."
                if many:
                    where = f"{self._name(monitor, main)} of {len(monitors)}, right now. Give positions on the 0-{GRID} grid over this picture."
            else:
                where = f"The screen right now, {shot.width} by {shot.height} pixels."
                if many:
                    where = f"{self._name(monitor, main)} of {len(monitors)}, right now, {shot.width} by {shot.height} pixels."
            if after:
                where = f"{after} " + (f"{self._name(monitor, main)} now:" if many else "The screen now:")
            if many:
                where += await self._map_line(monitors, allowed, [monitor])
            return where, [("", shot)]

        looks: dict[int, Look] = {}
        shots: list[tuple[str, Shot]] = []
        for monitor in chosen:
            look, shot = await self._capture(monitor, epoch)
            looks[look.screen] = look
            size = "" if self.aim == "grid" else f", {shot.width} by {shot.height} pixels"
            shots.append((f"{self._name(monitor, main)}{size}:", shot))
        self._looks = looks
        self._focus = None
        numbers = ", ".join(str(monitor.number) for monitor in chosen)
        unit = f"on the 0-{GRID} grid over that screen's picture" if self.aim == "grid" else "in that screen's picture"
        text = f"Screens {numbers} right now, each as its own picture below. When you act, give `monitor` (the screen's number) and the position {unit}."
        text += await self._map_line(monitors, allowed, chosen)
        return text, shots

    def _look_for(self, value: Any) -> Look:
        if not self._looks:
            raise _NotLooked()
        if value is not None and str(value).strip() != "":
            try:
                number = int(str(value).strip())
            except ValueError as error:
                raise HandsError("monitor must be a screen number like 2.") from error
            if number in self._looks:
                return self._looks[number]
            if len(self._looks) == 1 and 0 in self._looks:
                return self._looks[0]
            seen = ", ".join(str(k) for k in sorted(self._looks))
            raise HandsError(f'Your latest look did not show screen {number} (it showed {seen}). Look at it first: screenshot with monitor "{number}".')
        if len(self._looks) == 1:
            return next(iter(self._looks.values()))
        if self._focus in self._looks:
            return self._looks[self._focus]
        keys = [str(k) for k in sorted(self._looks)]
        seen = ", ".join(keys[:-1]) + f" and {keys[-1]}"
        raise HandsError(f"Your latest look showed screens {seen}: say which one this is on with `monitor`.")

    async def _still_there(self, look: Look) -> None:
        if look.area is None:
            return
        monitors, _allowed = await self._screens()
        if monitors and look.area not in {m.area for m in monitors}:
            raise _ScreensChanged()

    async def _zoom(self, args: dict[str, Any], epoch: int) -> Shot:
        if not self._looks:
            raise HandsError("Take a screenshot first: the region is given on the latest screenshot.")
        look = self._look_for(args.get("monitor"))
        region = args.get("region")
        if not isinstance(region, (list, tuple)) or len(region) != 4:
            raise HandsError("region must be [x0, y0, x1, y1].")
        width, height = (GRID, GRID) if self.aim == "grid" else (look.width, look.height)
        x0, y0, x1, y1 = (float(value) for value in region)
        box = (min(x0, x1) / width, min(y0, y1) / height, max(x0, x1) / width, max(y0, y1) / height)
        await self._still_there(look)
        await self._settled()
        self._check(epoch)
        if look.area is None:
            return await self._hands.run(self._hands.zoom, box, self._limits.max_dim)
        return await self._hands.run(self._hands.zoom, box, self._limits.max_dim, 90, look.area)

    # ── Nishana ─────────────────────────────────────────────────────────────

    def _pixel(self, args: dict[str, Any], key: str, screen_key: str = "monitor") -> Spot:
        look = self._look_for(args.get(screen_key) if args.get(screen_key) is not None else args.get("monitor"))
        value = args.get(key)
        if not isinstance(value, (list, tuple)) or len(value) != 2:
            raise HandsError(f"{key} must be [x, y].")
        x, y = float(value[0]), float(value[1])
        if self.aim == "grid":
            if not (0 <= x <= GRID and 0 <= y <= GRID):
                raise HandsError(f"({int(x)}, {int(y)}) is off the grid: both numbers go from 0 to {GRID}.")
            return Spot(min(x / GRID, 1.0), min(y / GRID, 1.0), look)
        if not (0 <= x < look.width and 0 <= y < look.height):
            raise HandsError(f"({int(x)}, {int(y)}) is outside the screenshot, which is {look.width} by {look.height} pixels.")
        return Spot(*to_fraction(x, y, look.width, look.height), look)

    async def _find(self, description: Any, epoch: int, screen: Any = None) -> Spot:
        """UI-TARS se: ye cheez screen par abhi kahan hai."""
        words = " ".join(str(description or "").split())
        if len(words) < 3:
            raise HandsError("Describe the element to act on.")
        if self._aimer is None:
            raise AimError("Screen control is set to UI-TARS, but the pointing model is not set up.", "no_key")
        monitors, allowed = await self._screens()
        chosen = self._choose(screen, monitors, allowed)
        if len(chosen) > 1:
            raise HandsError("Name one screen with `monitor`.")
        monitor = chosen[0] if chosen else await self._default_screen(allowed)
        look, shot = await self._capture(monitor, epoch, self._limits.aim_max_dim, 28)
        x, y = await self._aimer.locate(words, shot)
        self._check(epoch)
        return Spot(*to_fraction(x, y, shot.width, shot.height), look)

    async def _spot(self, args: dict[str, Any], epoch: int, *, start: bool = False) -> Spot:
        screen_key = "start_monitor" if start else "monitor"
        if self.aim in ("claude", "grid"):
            spot = self._pixel(args, "start_coordinate" if start else "coordinate", screen_key)
            await self._still_there(spot.look)
            return spot
        screen = args.get(screen_key) if args.get(screen_key) is not None else args.get("monitor")
        return await self._find(args.get("start_target" if start else "target"), epoch, screen)

    def _where(self, spot: Spot) -> str:
        """Jagah, us tasveer ke pixel mein jo dimagh dekhta hai — taake wo agli tasveer par jaanch sake."""
        if self.aim == "grid":
            return f"({int(spot.fx * GRID)}, {int(spot.fy * GRID)})"
        look = self._looks.get(spot.look.screen)
        width, height = (look.width, look.height) if look else (self._limits.max_dim, round(self._limits.max_dim * 9 / 16))
        place = f"({int(spot.fx * width)}, {int(spot.fy * height)})"
        return f"{place} on screen {spot.look.screen}" if len(self._looks) > 1 and spot.look.screen else place

    def _acted_on(self, spot: Spot) -> None:
        if spot.look.screen:
            self._focus = spot.look.screen
        self._tell_area(spot.look)

    def _tell_area(self, look: Look) -> None:
        if look.area is None or look.area == self._told_area:
            return
        self._told_area = look.area
        self._notify("where", area=list(look.area))

    # ── Kaam ────────────────────────────────────────────────────────────────

    async def _act(self, name: str, args: dict[str, Any], epoch: int) -> str:
        hands = self._hands
        if name == "wait":
            await hands.run(hands.wait, float(args.get("duration") or 1.0))
            return "Waited."

        held = modifier_keys(str(args.get("text") or "")) if name not in ("type", "key") else []
        told = self.aim == "uitars"  # UI-TARS ne jagah chuni: dimagh ko batao kahan

        if name in CLICKS:
            button, count, _verb = CLICKS[name]
            spot = await self._spot(args, epoch)
            await self._guard(epoch)
            await hands.run(self._with_area(hands.click, spot.look), spot.fx, spot.fy, button, count, held)
            self._acted_on(spot)
            return f"Clicked at {self._where(spot)}." if told else "Clicked."

        if name == "mouse_move":
            spot = await self._spot(args, epoch)
            await self._guard(epoch)
            await hands.run(self._with_area(hands.move, spot.look), spot.fx, spot.fy)
            self._acted_on(spot)
            return f"The pointer is at {self._where(spot)}." if told else "Moved."

        if name == "left_click_drag":
            start = await self._spot(args, epoch, start=True)
            end = await self._spot(args, epoch)
            await self._guard(epoch)
            if start.look.area is None and end.look.area is None:
                await hands.run(hands.drag, start.fraction, end.fraction, held)
            else:
                await hands.run(
                    functools.partial(hands.drag, area=start.look.area, end_area=end.look.area),
                    start.fraction, end.fraction, held,
                )
            self._acted_on(end)
            return f"Dragged from {self._where(start)} to {self._where(end)}." if told else "Dragged."

        if name == "scroll":
            direction = str(args.get("scroll_direction") or "down").lower()
            if direction not in ("up", "down", "left", "right"):
                raise HandsError("scroll_direction must be up, down, left or right.")
            has_place = bool(args.get("coordinate")) if self.aim in ("claude", "grid") else bool(str(args.get("target") or "").strip())
            spot = await self._spot(args, epoch) if has_place else None
            await self._guard(epoch)
            if spot is None:
                await hands.run(hands.scroll, direction, int(args.get("scroll_amount") or 3), None, held)
            else:
                await hands.run(self._with_area(hands.scroll, spot.look), direction, int(args.get("scroll_amount") or 3), spot.fraction, held)
                self._acted_on(spot)
            return f"Scrolled {direction}."

        if name == "type":
            text = str(args.get("text") or "")
            if not text:
                raise HandsError("There is no text to type.")
            await self._guard(epoch)
            await hands.run(hands.type_text, text)
            return "Typed."

        if name == "key":
            chords = parse_keys(str(args.get("text") or ""))
            await self._guard(epoch)
            await hands.run(hands.press, chords, int(args.get("repeat") or 1))
            return "Pressed."

        raise HandsError(f"{name} is not a screen tool.")

    @staticmethod
    def _with_area(action: Callable[..., Any], look: Look) -> Callable[..., Any]:
        return action if look.area is None else functools.partial(action, area=look.area)

    async def _guard(self, epoch: int) -> None:
        """Haath lagane se theek pehle: user bol to nahi raha, roka to nahi gaya, mouse user ke haath mein to nahi."""
        while time.monotonic() < self._hold_until:
            self._check(epoch)
            await asyncio.sleep(0.05)
        self._check(epoch)
        if mouse_taken():
            raise HandsError(MOUSE_TAKEN)
        if await self._hands.run(self._hands.user_moved):
            raise UserTookMouse()
