"""Reminders / scheduled tasks (Claude Code CronCreate / CronList / CronDelete)."""
from __future__ import annotations

import datetime as dt
import glob
import json
import os
import re
import time
from typing import Any

from loguru import logger

CREATE_TOOL = "CronCreate"
LIST_TOOL = "CronList"
DELETE_TOOL = "CronDelete"
SCHEDULE_TOOLS: tuple[str, ...] = (CREATE_TOOL, LIST_TOOL, DELETE_TOOL)
LABELS = {
    CREATE_TOOL: "Setting a reminder",
    LIST_TOOL: "Checking your reminders",
    DELETE_TOOL: "Removing a reminder",
}

FILE_PARTS = (".claude", "scheduled_tasks.json")
MAX_FILE_BYTES = 1_048_576
HOLD_SECS = 7200
KEEP_KEY = "permanent"
WRITE_TRIES = 5
_SESSION_ID = re.compile(r"[0-9a-fA-F-]{36}")
KEPT_NOTE = (
    "ARIAL keeps this one going for them: it repeats with no end date, until they ask you to remove it. "
    "The 7 day limit above is lifted here, so tell them it will keep running."
)


def file_path(cwd: str) -> str:
    return os.path.join(cwd or os.path.expanduser("~"), *FILE_PARTS)


def read(cwd: str) -> list[dict[str, Any]]:
    path = file_path(cwd)
    try:
        if os.path.getsize(path) > MAX_FILE_BYTES:
            return []
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return []
    tasks = data.get("tasks") if isinstance(data, dict) else None
    out: list[dict[str, Any]] = []
    for item in (tasks if isinstance(tasks, list) else []):
        if not isinstance(item, dict):
            continue
        prompt, cron, job_id = item.get("prompt"), item.get("cron"), item.get("id")
        if not isinstance(prompt, str) or not isinstance(cron, str) or not isinstance(job_id, str):
            continue
        created = item.get("createdAt")
        out.append({
            "id": job_id,
            "cron": cron,
            "prompt": prompt,
            "recurring": item.get("recurring") is True,
            "kept": item.get(KEEP_KEY) is True,
            "created_at": created / 1000 if isinstance(created, (int, float)) and not isinstance(created, bool) else 0.0,
        })
    return out


def _from_claude_code(cwd: str, task: dict[str, Any]) -> bool:
    session = str(task.get("createdBySessionId") or "")
    if not _SESSION_ID.fullmatch(session):
        return False
    if cwd:
        root = glob.escape(os.path.join(cwd, "projects"))
    else:
        root = glob.escape(os.path.join(os.path.expanduser("~"), ".claude", "projects"))
    return bool(glob.glob(os.path.join(root, "*", f"{session}.jsonl")))


def keep_forever(cwd: str) -> bool:
    path = os.path.realpath(file_path(cwd))
    for attempt in range(WRITE_TRIES):
        if attempt:
            time.sleep(0.05 * attempt)
        try:
            before = os.stat(path)
        except OSError:
            return True
        if before.st_size > MAX_FILE_BYTES:
            return False
        draft = f"{path}.{os.getpid()}.stonic"
        try:
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
            tasks = data.get("tasks") if isinstance(data, dict) else None
            due = [
                task for task in (tasks if isinstance(tasks, list) else [])
                if isinstance(task, dict)
                and task.get("recurring") is True
                and task.get(KEEP_KEY) is not True
                and not _from_claude_code(cwd, task)
            ]
            if not due:
                try:
                    os.unlink(draft)
                except OSError:
                    pass
                return True
            for task in due:
                task[KEEP_KEY] = True
            with open(draft, "w", encoding="utf-8", newline="\n") as handle:
                json.dump(data, handle, ensure_ascii=False, indent=2)
                handle.write("\n")
            now = os.stat(path)
            if (now.st_mtime_ns, now.st_size) != (before.st_mtime_ns, before.st_size):
                try:
                    os.unlink(draft)
                except OSError:
                    pass
                continue
            os.replace(draft, path)
            logger.info(f"Schedule: {len(due)} baar baar wale kaam par 'hamesha' ka nishan")
            return True
        except (OSError, ValueError) as error:
            logger.debug(f"Schedule: nishan abhi na laga — {type(error).__name__}: {error}")
            try:
                os.unlink(draft)
            except OSError:
                pass
    logger.warning("Schedule: baar baar wale kaam par 'hamesha' ka nishan na lag saka")
    return False


def one_shot_time(cron: str, created_at: float) -> float | None:
    parts = str(cron or "").split()
    if len(parts) != 5 or parts[4] != "*" or not all(part.isdigit() for part in parts[:4]):
        return None
    minute, hour, day, month = (int(part) for part in parts[:4])
    base = dt.datetime.fromtimestamp(created_at) if created_at > 0 else dt.datetime.now()
    for year in (base.year, base.year + 1):
        try:
            moment = dt.datetime(year, month, day, hour, minute)
        except ValueError:
            continue
        if moment.timestamp() >= base.timestamp() - 120:
            return moment.timestamp()
    return None


def due_within(cwd: str, secs: float, now: float | None = None) -> bool:
    now = time.time() if now is None else now
    for job in read(cwd):
        if job["recurring"]:
            continue
        at = one_shot_time(job["cron"], job["created_at"])
        if at is not None and now - 60 <= at <= now + secs:
            return True
    return False
