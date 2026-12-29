"""Known people & voice/face registry for stonic_voice."""
from __future__ import annotations

import json
from pathlib import Path


def load_people(visual_memories_dir: Path) -> list[dict]:
    faces_path = visual_memories_dir / "faces.json"
    if not faces_path.exists():
        return []
    try:
        data = json.loads(faces_path.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            return []
        return [{"id": p.get("id", ""), "name": p.get("name", "")} for p in data if p.get("name")]
    except Exception:
        return []
