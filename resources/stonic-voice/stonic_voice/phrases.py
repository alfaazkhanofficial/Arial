"""Short acknowledgment and conversational filler phrase bank."""
from __future__ import annotations

import random

ACKS = (
    "On it.",
    "One moment.",
    "Let me check that.",
    "Got it.",
    "Working on that now.",
)


def pick_ack(seed: int | None = None) -> str:
    rng = random.Random(seed) if seed is not None else random
    return rng.choice(ACKS)
