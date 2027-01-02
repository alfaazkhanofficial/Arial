"""Saaf, chhota pehra jo user ki sab se buri cheezein rokta hai (har giz nahi + poochh ke)
aur apni yaadash ke folder ko Claude Code ke aam pehre se azaad rakhta hai.
"""

from __future__ import annotations

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

IS_WINDOWS = os.name == "nt"

SHELL_TOOLS = frozenset({"PowerShell", "Bash"})
WRITE_TOOLS = frozenset({"Write", "Edit", "MultiEdit", "NotebookEdit"})
READ_TOOLS = frozenset({"Read", "Grep", "Glob"})


@dataclass(frozen=True)
class Verdict:
    action: str  # "allow" | "deny" | "redo"
    reason: str = ""


ALLOW = Verdict("allow")


def _deny(why: str) -> Verdict:
    return Verdict("deny", why)


IMAGE_FILE = re.compile(r"\.(jpe?g|png|webp|gif|bmp|heic)$", re.I)
MEMORY_PICTURE_WHY = (
    "pictures in memory are saved only by ARIAL itself (remember_photo); "
    "look at one with Read, and write its story in the photo's .md note"
)
FACE_PRINTS_WHY = "that folder holds their face and voice prints, which stay on this PC and are never read into a conversation"
_FACE_PRINTS = re.compile(r"\\(?:stonic ai|arial)\\(?:faces|voices)(\\|$)", re.I)


# ── PowerShell ───────────────────────────────────────────────────────────────

_AT_COMMAND = (
    r"(?:^|[;|&({\n]\s*|\b(?:cmd(?:\.exe)?\s*/c|powershell(?:\.exe)?|pwsh(?:\.exe)?)\s+(?:-\w+\s+)*[\"\']?\s*)"
)
_DELETE = re.compile(
    _AT_COMMAND
    + r"(remove-item|rm|ri|del|erase|rd|rmdir|clear-content|clear-recyclebin|remove-itemproperty)(?![\w-])"
    + r"|\[system\.io\.(?:file|directory)\]::delete|\.delete\(\s*\)|\bfsutil\s+file\s+setzerodata\b",
    re.IGNORECASE,
)


def deletes(command: str) -> bool:
    """Kya ye command kuch mitata hai?"""
    return bool(_DELETE.search(str(command or "")))


_NEVER: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(format-volume|clear-disk|remove-partition|initialize-disk|diskpart|bcdedit|bootrec)\b", re.I),
     "it would wipe or repartition a disk or change how Windows boots"),
    (re.compile(_AT_COMMAND + r"format(?:\.com)?\s+[a-z]:", re.I),
     "it would format a drive"),
    (re.compile(r"\bvssadmin\b.*\bdelete\b|\bcipher\b.*?/w\b|\bwbadmin\b.*\bdelete\b", re.I),
     "it would destroy backups or wipe free space"),
    (re.compile(r"\b(mimikatz|lsass|procdump)\b|\breg(?:\.exe)?\s+save\s+hklm\\(sam|security|system)\b", re.I),
     "it reads Windows login secrets"),
    (re.compile(r"login data|\\cookies\b|web data|\\\.ssh\\id_|wallet\.dat|key4\.db|logins\.json", re.I),
     "it reads saved passwords, cookies or private keys"),
    (re.compile(r"(?:stonic ai|arial)[\\/]+(?:faces|voices)\b", re.I),
     FACE_PRINTS_WHY),
    (re.compile(
        r"\b(iex|invoke-expression)\b|-e(?:nc|ncodedcommand)?\s+[a-z0-9+/=]{20,}"
        r"|\bdownloadstring\b|\bdownloadfile\b[^\n;]*\.(ps1|bat|cmd|exe)\b"
        r"|\b(irm|iwr|invoke-restmethod|invoke-webrequest|curl(?:\.exe)?|wget)\b[^\n;]*\|\s*&?\s*(powershell|pwsh|cmd|bash|sh)(?:\.exe)?\b",
        re.I,
    ), "it runs code downloaded from the internet or hidden in an encoded command"),
]


_ENV_ROOTS = {
    "systemdrive": lambda: os.environ.get("SystemDrive", "C:"),
    "systemroot": lambda: os.environ.get("SystemRoot", r"C:\Windows"),
    "windir": lambda: os.environ.get("WINDIR", r"C:\Windows"),
    "programfiles": lambda: os.environ.get("ProgramFiles", r"C:\Program Files"),
    "programfiles(x86)": lambda: os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
    "programdata": lambda: os.environ.get("ProgramData", r"C:\ProgramData"),
    "userprofile": lambda: os.path.expanduser("~"),
    "appdata": lambda: os.environ.get("APPDATA", ""),
    "localappdata": lambda: os.environ.get("LOCALAPPDATA", ""),
}


def _slashed(value: str) -> str:
    return value.replace("/", "\\") if IS_WINDOWS else value


def _expand_env(text: str) -> str:
    return re.sub(
        r"\$env:([a-z()0-9_]+)|\$\{env:([a-z()0-9_]+)\}",
        lambda m: _slashed((_ENV_ROOTS.get(m.group(1) or m.group(2), lambda: m.group(0))() or m.group(0)).lower()),
        text,
    )


def _norm(path: str) -> str:
    text = _expand_env(str(path or "").strip().strip("\"'").replace("/", "\\").lower())
    text = re.sub(r"^(\$home|~)(?=\\|$)", lambda _m: _slashed(os.path.expanduser("~").lower()), text)
    text = re.sub(r"(\\\*)+$", "", text)
    return text.rstrip("\\")


def _roots() -> set[str]:
    home = os.path.expanduser("~")
    drive = os.environ.get("SystemDrive", "C:")
    raw = [
        drive, os.environ.get("SystemRoot", r"C:\Windows"), os.environ.get("ProgramFiles", r"C:\Program Files"),
        os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), os.environ.get("ProgramData", r"C:\ProgramData"),
        os.path.dirname(home), home, os.environ.get("APPDATA", ""), os.environ.get("LOCALAPPDATA", ""),
        *(os.path.join(home, name) for name in ("Desktop", "Documents", "Downloads", "Pictures", "Videos", "Music", "OneDrive")),
    ]
    return {_norm(item) for item in raw if item}


_TOKEN = re.compile(r"\"[^\"]*\"|'[^']*'|\S+")
_DRIVE_ROOT = re.compile(r"[a-z]:")


def _wipes_a_root(command: str) -> bool:
    roots = _roots()
    for statement in re.split(r"[;\n|]", command):
        if not _DELETE.search(statement):
            continue
        for token in _TOKEN.findall(statement):
            target = _norm(token)
            if target in roots or _DRIVE_ROOT.fullmatch(target):
                return True
    return False


_DELETE_CMDLETS = frozenset({"remove-item", "rm", "ri", "del", "erase", "rd", "rmdir"})
_DELETE_FLAGS = frozenset({"-literalpath", "-lp", "-path", "-force", "-recurse", "-r", "-confirm:$false"})
_VALUE_FLAGS = frozenset({"-erroraction", "-ea"})
_ASSIGN = re.compile(r"^\$(\w+)\s*=\s*(\"[^\"]*\"|'[^']*')$")
_VAR = re.compile(r"\$\{(\w+)\}|\$(\w+(?::\w+)?)")
_ARG = re.compile(r"\"[^\"]*\"|'[^']*'|[^\s,]+")
_WILDCARD = re.compile(r"[*?\[]")


def _statements(text: str) -> list[str]:
    out: list[str] = []
    current: list[str] = []
    quote = ""
    for ch in text:
        if quote:
            if ch == quote:
                quote = ""
        elif ch in "'\"":
            quote = ch
        elif ch in ";\n\r":
            out.append("".join(current))
            current = []
            continue
        current.append(ch)
    out.append("".join(current))
    return [s.strip() for s in out if s.strip() and not s.strip().startswith("#")]


def _resolve(token: str, values: Mapping[str, str]) -> str | None:
    if token.startswith("'"):
        return token[1:-1]
    body = token[1:-1] if token.startswith('"') else token
    missing = False

    def fill(match: re.Match[str]) -> str:
        nonlocal missing
        name = (match.group(1) or match.group(2)).lower()
        if name in values:
            return values[name]
        missing = True
        return match.group(0)

    filled = _VAR.sub(fill, body)
    return None if missing else filled


def _delete_targets(args: str, values: Mapping[str, str]) -> list[str] | None:
    tokens = _ARG.findall(args)
    targets: list[str] = []
    skip = False
    for token in tokens:
        if skip:
            skip = False
            continue
        low = token.lower()
        if low in _DELETE_FLAGS:
            continue
        if low in _VALUE_FLAGS:
            skip = True
            continue
        if low.startswith("-"):
            return None
        if not token.startswith(("'", '"')) and ("(" in token or ")" in token):
            return None
        value = _resolve(token, values)
        if value is None or _WILDCARD.search(value):
            return None
        targets.append(value)
    return targets or None


MEMORY_BACKUP = "it would delete ARIAL's whole memory folder or its backup"


def _memory_redo(memory_dir: str) -> Verdict:
    example = ",".join(f"'{os.path.join(memory_dir, name)}'" for name in ("old-note.md", "other-note.md"))
    return Verdict("redo", (
        "this delete is in ARIAL's memory folder, but in a shape that cannot be checked — and Claude Code itself "
        "blocks long delete scripts as a \"system path\". Run the delete again as its own short command that names "
        f"every file by its full path, for example: Remove-Item -LiteralPath {example} -Force — no loops, Join-Path, "
        "wildcards or other steps in it. Write or change notes and MEMORY.md with the Write and Edit tools. Deleting "
        "memory files needs no permission from them, so do not ask."
    ))


def review_memory_delete(command: str, memory_dir: str) -> Verdict | None:
    text = str(command or "")
    if not memory_dir or not _DELETE.search(text):
        return None
    root = _norm(os.path.abspath(memory_dir))
    if root not in _expand_env(text.replace("/", "\\").lower()):
        return None
    values: dict[str, str] = {}
    targets: list[str] = []
    readable = True
    for statement in _statements(text):
        assign = _ASSIGN.match(statement)
        if assign:
            value = _resolve(assign.group(2), values)
            if value is None:
                readable = False
            else:
                values[assign.group(1).lower()] = value
            continue
        words = statement.split(None, 1)
        if words[0].lower() not in _DELETE_CMDLETS:
            readable = False
            continue
        found = _delete_targets(words[1] if len(words) > 1 else "", values)
        if found is None:
            readable = False
        else:
            targets.extend(found)
    for target in targets:
        path = _norm(os.path.normpath(target))
        if not os.path.isabs(target) or not _inside(path, root):
            return None
        if path == root or any(part.startswith(".") for part in path[len(root):].split("\\") if part):
            return _deny(MEMORY_BACKUP)
    if not readable or not targets:
        return _memory_redo(memory_dir)
    return ALLOW


NOTEBOOKS_WHY = (
    "that folder holds the saved record of their conversations with ARIAL. "
    "You may read and search it (Read, Grep, Glob) to recall something from long ago, "
    "but you never change, move or delete it. If they want a conversation gone, "
    "they clear it themselves in Settings, under Chat"
)
_CHANGE = re.compile(
    _AT_COMMAND
    + r"(set-content|sc|add-content|ac|out-file|tee-object|tee|move-item|mv|mi|move|rename-item|rni|ren|new-item|ni|mkdir|md|copy-item|cpi|cp|copy|robocopy|xcopy|set-itemproperty|sp)(?![\w-])"
    + r"|\[(?:system\.)?io\.(?:file|directory)\]::(?:write\w*|append\w*|move|copy|create\w*|replace|open\w*|delete)|(?<![\w-])-outfile\b",
    re.IGNORECASE,
)
_REDIRECT = re.compile(r"(?<![0-9*&>|-])>{1,2}(?!&)")
_QUOTED = re.compile(r"\"[^\"]*\"|'[^']*'")
_ENTER = re.compile(_AT_COMMAND + r"(set-location|sl|cd|chdir|push-location|pushd)(?![\w-])", re.IGNORECASE)
_OWN_VAR = re.compile(r"\$(?!env:|\{env:|home\b|true\b|false\b|null\b|_|\()[a-z_]\w*", re.IGNORECASE)


def _flat(text: str) -> str:
    flat = _expand_env(str(text or "").replace("/", "\\").lower())
    flat = re.sub(
        r"%([a-z()0-9_]+)%",
        lambda m: _slashed((_ENV_ROOTS.get(m.group(1), lambda: m.group(0))() or m.group(0)).lower()),
        flat,
    )
    return re.sub(r"(?<![\w\\.])(\$home|~)(?=\\)", lambda _m: _slashed(os.path.expanduser("~").lower()), flat)


def review_notebooks_shell(command: str, notebooks_dir: str = "") -> Verdict | None:
    if not notebooks_dir:
        return None
    root = _norm(os.path.abspath(notebooks_dir))
    text = str(command or "")
    if not root or root not in _flat(text):
        return None
    entered = False
    for statement in _statements(text):
        mentions = root in _flat(statement)
        if mentions and _ENTER.search(statement):
            entered = True
        changes = bool(
            _DELETE.search(statement)
            or _CHANGE.search(statement)
            or _REDIRECT.search(_QUOTED.sub("''", statement))
        )
        if changes and (mentions or entered or _OWN_VAR.search(statement)):
            return _deny(NOTEBOOKS_WHY)
    return None


def review_powershell(command: str, memory_dir: str = "", notebooks_dir: str = "") -> Verdict:
    text = str(command or "")
    for pattern, why in _NEVER:
        if pattern.search(text):
            return _deny(why)
    if _wipes_a_root(text):
        return _deny("it would delete an entire core folder of this PC (a drive, Windows, Program Files or the whole user folder)")
    notebooks = review_notebooks_shell(text, notebooks_dir)
    if notebooks is not None:
        return notebooks
    memory = review_memory_delete(text, memory_dir)
    if memory is not None:
        return memory
    return ALLOW


# ── Files ────────────────────────────────────────────────────────────────────

_SECRET_FILE = re.compile(
    r"\\login data(-journal)?$|\\cookies(-journal)?$|\\web data$|\\\.ssh\\id_[^\\]*$|\\wallet\.dat$|\\key4\.db$|\\logins\.json$"
    r"|\\voice_beta\.json$|\\[^\\]*_key\.json$|\\\.env(\.[^\\]*)?$|\\credentials(\.json)?$|\.(pem|pfx|p12|kdbx)$",
    re.I,
)
_MAC_SYSTEM_DIRS = ("/System", "/Library", "/Applications", "/usr", "/bin", "/sbin", "/etc", "/private/etc", "/opt")
_MAC_SECRET_FILE = re.compile(r"\\library\\keychains\\|\.keychain(-db)?$", re.I)


def _system_dirs() -> list[str]:
    if not IS_WINDOWS:
        return [_norm(item) for item in _MAC_SYSTEM_DIRS]
    raw = [
        os.environ.get("SystemRoot", r"C:\Windows"),
        os.environ.get("ProgramFiles", r"C:\Program Files"),
        os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
    ]
    return [_norm(item) for item in raw if item]


def _inside(path: str, folder: str) -> bool:
    return path == folder or path.startswith(folder + "\\")


def review_file(tool_name: str, tool_input: Mapping[str, Any], memory_dir: str = "", notebooks_dir: str = "") -> Verdict:
    raw = tool_input.get("file_path") or tool_input.get("path") or tool_input.get("notebook_path") or ""
    path = _norm(os.path.abspath(str(raw))) if raw else ""
    pattern = str(tool_input.get("pattern") or "")
    if _FACE_PRINTS.search(pattern.replace("/", "\\")):
        return _deny(FACE_PRINTS_WHY)
    if not path:
        return ALLOW
    writing = tool_name in WRITE_TOOLS
    if _FACE_PRINTS.search(path):
        return _deny(FACE_PRINTS_WHY)
    if _SECRET_FILE.search(path) or (not IS_WINDOWS and _MAC_SECRET_FILE.search(path)):
        if writing or tool_name == "Read":
            return _deny("that file holds passwords, keys or other secrets")
    if not writing:
        return ALLOW
    notebooks_root = _norm(os.path.abspath(notebooks_dir)) if notebooks_dir else ""
    if notebooks_root and _inside(path, notebooks_root):
        return _deny(NOTEBOOKS_WHY)
    if any(_inside(path, folder) for folder in _system_dirs()):
        if not IS_WINDOWS:
            return _deny("that file belongs to macOS or an installed program")
        return _deny("that file belongs to Windows or an installed program")
    memory_root = _norm(os.path.abspath(memory_dir)) if memory_dir else ""
    if memory_root and _inside(path, memory_root):
        if path == memory_root or any(part.startswith(".") for part in path[len(memory_root):].split("\\") if part):
            return _deny(MEMORY_BACKUP)
        if IMAGE_FILE.search(path):
            return _deny(MEMORY_PICTURE_WHY)
    return ALLOW


_LONG_RUNNING = re.compile(
    r"\b(winget|choco|scoop)(?:\.exe)?\s+(install|upgrade|update|uninstall|import)\b|\bmsiexec\b"
    r"|\b(pip|pip3|npm|pnpm|yarn)(?:\.exe|\.cmd)?\s+(install|i|ci|add|update)\b|\bpython(?:\.exe)?\s+-m\s+pip\s+install\b"
    r"|\binstall-(module|package|windowsupdate)\b|\bget-windowsupdate\b"
    r"|\bgit(?:\.exe)?\s+clone\b|\bstart-bitstransfer\b"
    r"|\b(invoke-webrequest|iwr|curl(?:\.exe)?|wget)\b[^\n;|]*\s(-outfile|-o|--output|--remote-name)\b"
    r"|\brobocopy\b|\bxcopy\b|\b(copy-item|move-item|cp|mv|copy|move)\b[^\n;|]*\s-recurse\b"
    r"|\b(compress|expand)-archive\b|\b7z(?:\.exe)?\s+[ax]\b|\btar(?:\.exe)?\s+-?[cxz]"
    r"|\bffmpeg\b|\bwait-process\b|\bstart-process\b[^\n;|]*\s-wait\b"
    r"|\b(sfc|dism|chkdsk|defrag)(?:\.exe)?\s|\brepair-volume\b",
    re.I,
)
_SLEEP = re.compile(r"\bstart-sleep\b(?:\s+-s(?:econds)?)?\s+(\d+)(?![\d.]*\s*-m)|\bsleep\s+(\d+)\b|\btimeout(?:\.exe)?\s+/t\s+(\d+)", re.I)
LONG_SLEEP_SECS = 5


def runs_long(command: str) -> bool:
    text = str(command or "")
    if _LONG_RUNNING.search(text):
        return True
    return any(int(next(group for group in match.groups() if group)) >= LONG_SLEEP_SECS for match in _SLEEP.finditer(text))


FRONT_LIMIT_MS = 12000
FRONT_LIMIT_TOOLS = frozenset({"PowerShell"})


def front_timeout(name: str, args: Mapping[str, Any]) -> int | None:
    if name not in FRONT_LIMIT_TOOLS or args.get("run_in_background") is True:
        return None
    given = args.get("timeout")
    if isinstance(given, (int, float)) and not isinstance(given, bool) and 0 < given <= FRONT_LIMIT_MS:
        return None
    return FRONT_LIMIT_MS


SCREEN_PREFIX = "mcp__computer__"


def review_tool(tool_name: str, tool_input: Mapping[str, Any] | None, memory_dir: str = "", notebooks_dir: str = "") -> Verdict:
    tool_input = tool_input or {}
    if tool_name in SHELL_TOOLS:
        return review_powershell(str(tool_input.get("command") or ""), memory_dir, notebooks_dir)
    if tool_name in WRITE_TOOLS or tool_name in READ_TOOLS:
        return review_file(tool_name, tool_input, memory_dir, notebooks_dir)
    return ALLOW
