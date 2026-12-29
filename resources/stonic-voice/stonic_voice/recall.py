"""Local chat & memory recall helper for stonic_voice."""
from __future__ import annotations

import json
from pathlib import Path


def search_jsonl_chats(chat_store_dir: Path, query: str, limit: int = 8) -> list[dict]:
    q = (query or "").strip().lower()
    if not q:
        return []
    chats_dir = chat_store_dir / "chats"
    if not chats_dir.exists():
        return []
    matches: list[dict] = []
    for file in sorted(chats_dir.glob("*.jsonl")):
        try:
            for line in file.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                row = json.loads(line)
                text = str(row.get("text", ""))
                if q in text.lower():
                    matches.append({"chatId": file.stem, "role": row.get("role", "user"), "text": text[:240], "ts": row.get("ts", 0)})
                    if len(matches) >= limit:
                        return matches
        except Exception:
            continue
    return matches
