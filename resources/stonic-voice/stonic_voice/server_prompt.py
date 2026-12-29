"""Dynamic server system prompt builder for ARIAL stonic_voice."""
from __future__ import annotations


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
