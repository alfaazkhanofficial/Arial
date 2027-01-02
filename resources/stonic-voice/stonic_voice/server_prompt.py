"""Dynamic system and turn note formatting for ARIAL stonic_voice (free local BYOK & cloud)."""
from __future__ import annotations

import json
from typing import Any

from stonic_voice import config


_OPEN_PREFIX = "@@STONIC:1:voice.open:"


def build_server_prompt(character_name: str = "ARIAL", language: str = "auto", extra_context: str = "") -> str:
    parts = [
        f"You are {character_name}, the ARIAL desktop voice companion.",
        "Respond concisely, naturally, and accurately.",
    ]
    if language and language != "auto":
        parts.append(f"Preferred response language: {language}.")
    if extra_context:
        parts.append(extra_context.strip())
    return "\n".join(parts)


def is_opening_cue(text: str) -> bool:
    if config.is_opening_cue(text):
        return True
    return bool(text and str(text).lstrip().startswith(_OPEN_PREFIX))


def _format_elsewhere(note: dict[str, Any]) -> str:
    lines_out: list[str] = ["[Earlier context from another surface or recent session:]"]
    summary = str(note.get("summary") or "").strip()
    if summary:
        lines_out.append(f"Summary: {summary}")
    for item in note.get("lines") or ():
        if isinstance(item, (list, tuple)) and len(item) == 2:
            role, content = item
            who = "User" if role == "user" else "You"
            lines_out.append(f"{who}: {content}")
    if note.get("more"):
        lines_out.append("(Older lines omitted.)")
    return "\n".join(lines_out)


def _format_speaker(note: dict[str, Any]) -> str:
    kind = str(note.get("kind") or "")
    if kind == "speaker":
        name = str(note.get("name") or "someone").strip()
        relation = str(note.get("relation") or "guest").strip()
        bits = [f"Speaker: {name} ({relation})"]
        if "can_work" in note:
            bits.append(f"can_work={bool(note['can_work'])}")
        if "can_know" in note:
            bits.append(f"can_know={bool(note['can_know'])}")
        if note.get("waited"):
            bits.append("waited")
        return "[" + "; ".join(bits) + "]"
    if kind == "stranger":
        return "[Speaker: unrecognized voice (stranger); keep private information off-limits unless the owner allows it.]"
    if kind == "introduced":
        who = str(note.get("name") or "the speaker").strip()
        return f"[Speaker change noticed: now talking with {who}.]"
    return json.dumps(note, ensure_ascii=False)


def _format_voice(note: dict[str, Any]) -> str:
    who = str(note.get("who") or "unknown")
    owner = str(note.get("owner") or "the owner")
    if who == "owner":
        visitors = ", ".join(str(v) for v in (note.get("visitors") or ()) if v)
        back = " (back after being away)" if note.get("back") else ""
        return f"[Speaker: {owner}{back}. Others present earlier: {visitors}.]" if visitors else f"[Speaker: {owner}{back}.]"
    parts = [f"Speaker: {who}"]
    if note.get("name"):
        parts.append(f"name={note['name']}")
    if note.get("relation"):
        parts.append(f"relation={note['relation']}")
    if note.get("number"):
        parts.append(f"guest#{note['number']}")
    if "work" in note:
        parts.append(f"can_work={bool(note['work'])}")
    if "know" in note:
        parts.append(f"can_know={bool(note['know'])}")
    if note.get("first"):
        parts.append("first_time=True")
    if note.get("waited"):
        parts.append(f"waited={note['waited']}s")
    if note.get("also"):
        parts.append("also=" + ",".join(str(a) for a in note["also"]))
    return "[" + "; ".join(parts) + "]"


def cue_marker(notes: list[Any]) -> str:
    """Render internal turn/floor/speaker/catch-up notes cleanly for local BYOK models."""
    rendered: list[str] = []
    for item in notes:
        if isinstance(item, str):
            text = item.strip()
            if text:
                rendered.append(text)
            continue
        if not isinstance(item, dict):
            continue
        kind = str(item.get("kind") or "")
        if kind == "cut-in":
            rendered.append("[They spoke while you were mid-step on the screen, so the work stopped here. Answer what they just said.]")
        elif kind == "stopped":
            rendered.append("[They asked you to stop, so the work stopped here. Confirm briefly.]")
        elif kind == "retry":
            rendered.append("[They did not hear your previous answer due to noise or interruption. Answer their last point again briefly.]")
        elif kind == "over-you":
            rendered.append("[They were speaking over you, so they did not hear your last line.]")
        elif kind == "jobs":
            jobs = "; ".join(str(j) for j in (item.get("jobs") or ()))
            if jobs:
                rendered.append(f"[Background tasks currently running: {jobs}]")
        elif kind == "elsewhere":
            rendered.append(_format_elsewhere(item))
        elif kind == "voice":
            rendered.append(_format_voice(item))
        elif kind in ("speaker", "stranger", "introduced"):
            rendered.append(_format_speaker(item))
        else:
            rendered.append(json.dumps(item, ensure_ascii=False))
    return "\n\n".join(rendered)


_TOOL_DESCRIPTIONS: dict[tuple[str, str], str] = {
    ("people", "remember_voice"): (
        "Remember a speaker's name, relationship, and permissions, or identify/update who is speaking on the microphone."
    ),
}


def hollow_tool(group: str, variant: str, name: str, schema: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Return local readable description & JSON schema for internal tools without gateway lookup."""
    desc = _TOOL_DESCRIPTIONS.get((group, name)) or f"Internal {group} tool ({name})."
    return desc, dict(schema)
