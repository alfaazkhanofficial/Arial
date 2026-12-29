<div align="center">

<img src="resources/public/logo.png" alt="ARIAL Logo" width="110" />

# ARIAL — OS Gen 1

**100% Free, Local-First Desktop AI Companion & Mobile Remote Assistant for Windows**

Created by **Alfaaz Khan**

[![Version](https://img.shields.io/badge/version-3.1.28%20(Gen%201)-0ea5e9?style=for-the-badge)](https://github.com/alfaazkhanofficial/Arial/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e?style=for-the-badge)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-6366f1?style=for-the-badge)](electron-builder.json)
[![BYOK](https://img.shields.io/badge/AI%20Engine-Bring%20Your%20Own%20Keys-10b981?style=for-the-badge)](#ai-engine-byok)
[![Community](https://img.shields.io/badge/YouTube-%40TezBuilds-FF0000?style=for-the-badge)](https://www.youtube.com/@TezBuilds)

[Latest Releases](https://github.com/alfaazkhanofficial/Arial/releases) · [Live ARIAL Remote PWA](https://arial-remote.alfaazkhan3617.workers.dev) · [Architecture Docs](docs/ARIAL_REMOTE_ARCHITECTURE.md) · [@TezBuilds YouTube](https://www.youtube.com/@TezBuilds)

</div>

---

**ARIAL** (`v3.1.28`) is an open-source, self-contained Electron desktop AI companion paired with an installable mobile PWA (**ARIAL Remote**). It runs **100% on your PC with your own API keys**—no paid cloud plans, no subscription walls, and no account lock-in.

## Table of Contents

- [Core Features](#core-features)
- [AI Engine (BYOK)](#ai-engine-byok)
- [ARIAL Remote (`apps/remote-pwa` & `desktop/remote`)](#arial-remote)
- [Repository Structure](#repository-structure)
- [Quick Start](#quick-start)
- [Building Windows Installers](#building-windows-installers)
- [Deploying ARIAL Remote & Relay](#deploying-arial-remote--relay)
- [Testing & Verification](#testing--verification)
- [Privacy, Security & License](#privacy-security--license)

---

## Core Features

### Desktop Workspace (`electron/` & `dist/`)
- **Holographic Workspace (`ARIAL Gen 1`):** Switch seamlessly between **New Mode** (real-time conversational voice & particle avatar), **Classic Mode**, and a compact **Floating** desktop companion bar.
- **Native Multi-Stage Onboarding:** Guides first-time setup with live hardware diagnostics (`onboarding:machine-scan`), profile personalization, companion character & persona selection, optional Day-1 visual & voice teaching, and holographic awakening (`electron/main/ipc/onboarding-handlers.js`, `electron/services/onboarding-*.js`, `electron/services/cinema-control.js`).
- **10 Holographic Characters (`electron/services/active-character.js`):**
  - **Female (`Aoede`):** `ARIAL` (default), `Partner`, `Best Friend`, `Assistant`, `Listener`, `Soulmate` — with customizable visual styles (`waves`, `bob`, `silk`).
  - **Male (`Charon`):** `Jarvis`, `Boyfriend`, `Bro`, `Mentor`.
- **78 AI Languages (`electron/services/ai-language.js`):** Listen and converse across 78 languages while keeping desktop menus in English.
- **Multi-Person Spectral Voice Recognition (`electron/services/voice-id.js` & `resources/stonic-voice/stonic_voice/voice_id.py`):**
  - Extracts 16-band normalized PCM spectral embeddings locally (`voice-id.json`, no audio recordings stored).
  - Supports owner voice enrollment plus additional family/guest voices with per-person capability toggles (`canWork` and `canKnow`) and configurable unknown-speaker behavior (`talk` / `ignore` / `stayQuiet`).
- **Visual Memories & Face Lock:**
  - **Visual Memories (`electron/services/visual-memory.js`):** Save photos with stories locally, generate thumbnails, and enroll/identify/rename/forget faces on-device (`sface.onnx` + MediaPipe WASM).
  - **Face Lock (`electron/services/facelock-core.js`, `electron/services/facelock-manager.js`):** Local webcam facial verification that locks sensitive PC execution until unlocked on the PC.
- **Persistent Memory, Notes & Chat Recall:**
  - **File Memory (`electron/services/file-memory/`):** Structured local `/memories` store plus root `SOUL.md` and `MEMORY.md`.
  - **Chat History & BM25 Recall (`chat-history.js`, `chat-carry.js`, `chat-index.js`):** JSONL session logging, cross-session carry-over, and local full-text search recall.
  - **Notes & To-dos:** Stored directly on local disk (`userData`) and synced cleanly with ARIAL Remote without any cloud login requirement.
- **Awareness, Wake Triggers & Automation:**
  - **Visual Hub & Gesture Control (`gesture-control.js`, `gesture-motor.js`):** Interactive visual canvas generation and webcam hand-gesture controls.
  - **Desktop Presence, Push-to-Talk & Clap/Wake Triggers (`desktop-presence.js`, `push-to-talk.js`, `resources/wake_word_bg.py`):** System-wide hotkey capture, double-clap detection, and active monitor awareness (`awareness-manager.js`).
  - **Local Auto-Updater (`electron/services/arial-updater.js`):** Signed manifest verification with HTTPS enforcement and configurable background checks (`auto_update.json`).

---

## AI Engine (BYOK)

ARIAL operates strictly in **Bring Your Own Keys (`byok`)** mode via encrypted local key storage (`electron/services/key-store.js`)—no cloud paywalls or metered allowances:

| Provider | Capabilities |
| --- | --- |
| **Google Gemini** | Live real-time voice (`gemini-3.8-live`), TTS (`gemini-3.8-flash-tts`, `gemini-2.5-flash-preview-tts`), reasoning (`gemini-3.5-flash-lite`, `gemini-3.8-flash`), search, and vision |
| **OpenRouter** | Multi-model routing, computer screen control (`computer-manager.js`), and desktop awareness |
| **Anthropic Claude** | High-reasoning agent brain & tool execution |
| **Windows SAPI Fallback** | Offline gender-matched `System.Speech` WAV synthesis (`desktop/remote/tts.js`) when offline or out of TTS quota |

---

## ARIAL Remote

Control, chat, view notes/tasks, trigger routines, and hold live voice/camera calls with your PC from any Android or iOS browser via the installable PWA hosted at **`https://arial-remote.alfaazkhan3617.workers.dev`**.

```mermaid
flowchart LR
    Phone["Phone Browser / Installed PWA<br/>(apps/remote-pwa)<br/>ECDSA P-256 Identity"] <-- "HTTPS /pair + WebSocket<br/>E2E Control & WebRTC Signaling" --> Relay["Cloudflare Workers + Durable Objects<br/>(services/cf-relay)<br/>arial-remote.alfaazkhan3617.workers.dev"]
    Relay <-- "Persistent PC WebSocket<br/>Challenge/Signature Auth" --> PC["ARIAL Desktop Coordinator<br/>(desktop/remote & remote-server.js)"]
    PC <--> Tools["PC Brain, Voice/SAPI TTS,<br/>SQLite Sync, PowerShell, File Inbox"]
```

- **Cryptographic Single-Use QR Pairing (`desktop/remote/pairing.js`):** Generates live QR SVG codes (`https://arial-remote.alfaazkhan3617.workers.dev/pair#pc=...&s=...&k=...`) with HMAC validation and explicit 6-digit SAS code approval inside **Settings → ARIAL Remote**.
- **Bidirectional SQLite Sync (`desktop/remote/sync-store.js`):** Keeps chats, notes, to-dos, routines, and active characters synchronized between PC and phone.
- **Permission & Face-Lock Gate (`desktop/remote/permissions.js`):** Respects granular permissions (`screenView`, `inputControl`, `fileTransfer`, `clipboardSync`, `systemControl`, `aiExecution`) and blocks remote control actions whenever Face Lock is active.

---

## Repository Structure

```text
ARIAL-REA/
├── apps/
│   └── remote-pwa/           # React + TypeScript + Vite installable mobile PWA
├── desktop/
│   └── remote/               # Coordinator, Gemini brain, SAPI TTS, pairing, permissions, SQLite sync
├── dist/                     # Desktop renderer bundle, CSS, MediaPipe/ONNX WASM, audio & onboarding assets
├── docs/                     # Architecture, spec-pack, and deployment guides
├── electron/
│   ├── main.js               # Electron main entrypoint, local static server, service bootstrap
│   ├── main.bytenode.js      # Optional bytenode compiled loader
│   ├── preload.js            # Context-isolated IPC bridge (electronAPI) & channel allowlist
│   ├── main/
│   │   ├── bootstrap/        # Local BYOK auth/profile initialization & data directory setup
│   │   ├── ipc/              # Modular IPC handlers (auth, chat, voice-id, visual-memory, remote, etc.)
│   │   └── shared/           # Canonical identity JSON & path helpers
│   └── services/             # Core desktop services (voice-id, visual-memory, file-memory, updater, etc.)
├── packages/
│   └── protocol/             # Shared envelope schema, validation, and binary file-chunk framing
├── resources/                # App icons, updater config, Python voice sidecar (`stonic-voice`), & media
├── scripts/                  # Release manifest & SHA-256 checksum generator
├── services/
│   ├── cf-relay/             # Cloudflare Worker + Durable Object permanent relay
│   └── free-relay/           # Standalone local/tunnel Node WebSocket relay fallback
├── tests/                    # Automated Node test suites
├── electron-builder.json     # Windows x64 NSIS & Portable packaging configuration
├── package.json              # Scripts, runtime dependencies, and v3.1.28 metadata
└── run.bat                   # One-click Windows launcher
```

---

## Quick Start

### Prerequisites
- **Windows 10 / 11 (x64)**
- **Node.js 20+** and **npm**
- **Python 3.10+** (only required if running the Python voice/computer sidecar runtimes from source)

### Run Locally
Double-click [`run.bat`](run.bat) or run:

```powershell
npm install
npm start
```

Verify a headless boot cleanly exits with `0`:

```powershell
npx electron . --dry-run
```

---

## Building Windows Installers

Packaging produces both an NSIS setup wizard and a standalone Portable executable in `release/` (gitignored):

```powershell
# Build both NSIS Setup + Portable (.exe)
npm run dist

# Or build individual targets:
npm run dist:nsis       # release/ARIAL-Setup-3.1.28.exe + .blockmap
npm run dist:portable   # release/ARIAL-Portable-3.1.28.exe
npm run pack            # Unpacked directory in release/win-unpacked

# Generate release manifests (latest-pc.json & SHA256SUMS.txt)
npm run release:manifest
```

---

## Deploying ARIAL Remote & Relay

```powershell
# 1. Build the mobile PWA
cd apps/remote-pwa
npm install
npm run build

# 2. Deploy PWA + Durable Object relay to Cloudflare Workers
cd ../../services/cf-relay
npx wrangler deploy
```

---

## Testing & Verification

Run all unit and integration suites (`node:test`):

```powershell
# Main suite (FileMemory store, Canonical Identity, Remote Server, Auto-Updater)
npm test

# Parity features suite (Chat history/recall, Visual Memory, Voice ID, AI Languages, Startup, Cinema/Film)
node --test tests/stonic-parity-features.test.js

# Remote clone & protocol spec compliance suites
node --test tests/arial-remote-clone.test.js tests/spec-pack-compliance.test.js
```

---

## Privacy, Security & License

- **Local-First & Zero Telemetry:** Profiles, voice embeddings (`voice-id.json`), face templates, chat logs, notes, and API keys remain locally on your PC under `%APPDATA%` / `Documents`.
- **Canonical Identity Enforcement:** Runtime prompts, remote bridges, and character guards enforce canonical `ARIAL` / `Alfaaz Khan` / `ARIAL Remote` attribution (`electron/services/arial-identity.js`).
- **Community & Tutorials:** Subscribe & connect on YouTube at [@TezBuilds](https://www.youtube.com/@TezBuilds).
- **License:** Released under the [MIT License](LICENSE) © 2026 **Alfaaz Khan**.
