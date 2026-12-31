<div align="center">

<img src="resources/public/logo.png" alt="ARIAL OS Gen 1 Logo" width="128" />

# ◈ ARIAL — OS GEN 1

**The Autonomous, Local-First AI Character & Companion Inside Your Windows PC**

*Voice-native intelligence · On-device ONNX Voice & Face ID · Live Visual Hub · Global 3D World Briefs · Encrypted Mobile Remote*

Created by **Alfaaz Khan** ([@TezBuilds](https://www.youtube.com/@TezBuilds))

[![Version](https://img.shields.io/badge/ARIAL_OS-v3.1.29_Gen_1-00f0ff?style=for-the-badge&labelColor=060b14)](https://github.com/alfaazkhanofficial/Arial/releases)
[![Platform](https://img.shields.io/badge/Windows-10_%2F_11_x64-38bdf8?style=for-the-badge&labelColor=060b14)](electron-builder.json)
[![Architecture](https://img.shields.io/badge/Engine-BYOK_Local--First-10b981?style=for-the-badge&labelColor=060b14)](#ai-engine--local-prompt-architecture)
[![Voice ID](https://img.shields.io/badge/Voice_ID-ONNX_256--Dim-8b5cf6?style=for-the-badge&labelColor=060b14)](#onnx-voice-recognition--speaker-filtering)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge&labelColor=060b14)](LICENSE)

[**Website**](https://arialai.vercel.app) · [**Releases**](https://github.com/alfaazkhanofficial/Arial/releases) · [**Live ARIAL Remote PWA**](https://arial-remote.alfaazkhan3617.workers.dev) · [**Architecture Docs**](docs/ARIAL_REMOTE_ARCHITECTURE.md) · [**@TezBuilds YouTube**](https://www.youtube.com/@TezBuilds)

</div>

---

> **ARIAL OS Gen 1 (`v3.1.29`)** is a 100% self-contained, local-first AI desktop operating layer built with Electron, React, and a Pipecat + Claude Agent SDK Python runtime. Powered entirely by **your own API keys (BYOK)** — zero subscriptions, zero cloud lock-in, and complete on-device privacy for your voiceprints, face templates, memories, and chats.

### ✨ What's New in `v3.1.29`
- **Global ARIAL Remote Pairing Popup:** Added a custom dark-glass + cyan approval modal (`electron/services/pair-popup.js`) that pops up anywhere in the PC app with the 6-digit verification code and Approve/Decline buttons.
- **Bulletproof QR Pairing & Sync:** Fixed `createPairingSession({ force: false })` wiping `pendingRequest` on background `remote:cloud-status` refreshes, added relay reconnect guard on approval, and added a JSON fallback in `RemoteSyncStore` for Electron 34 (`Node v20.19.1`).
- **ARIAL Remote PWA Upgrade:** Added the 5-step interactive **Welcome** walkthrough (`WelcomeOverlay.tsx`), **Run now** routine trigger (`automations.run`), Hinglish natural-language task parsing, offline/unpaired **To-do List** & **Notes** access, and `character.set` look sync.
- **Teach My Voice & Speaker Filtering Fix:** Fixed WeSpeaker ResNet34-LM Kaldi log-mel filterbank scaling (`voice_id.py`), enforced strict `unknown=ignore` blocking for strangers/gray-zone/short turns (`people.py`, `agent_service.py`), trimmed stale noise on turn start, fixed owner vs. guest enrollment classification, preserved the `unknown` policy on re-enroll, prevented `voice_worker.py` lingering processes, and resolved `invalid_chat_id` in `chat-history.js`.
- **Reliability & Parity Fixes:** Fixed `visual-memory.js` `faceEnroll()` preserving distinct enrolled faces, unified `before-quit` / `window-all-closed` service shutdown in `electron/main.js`, and restored DPAPI `key-store` handling for `auth.json`.
- **Draggable Floating Pill:** Implemented `DesktopPresence.drag(payload)` and `layoutAck()` in `electron/services/desktop-presence.js` with persistent position saving and screen clamping.
- **Refined Transparent Logos:** Removed black outer corners from all ARIAL icons and favicons across desktop, website, and Remote PWA.

---

## ⚡ System Architecture

```mermaid
flowchart TB
    subgraph UI["Renderer Layer (dist/)"]
        Orb["Holographic Core &<br/>10 Character Personas"]
        Hub["Unified 3-Tab Workspace<br/>Schedule | Visual Hub | Gesture"]
        World["Your World<br/>3D Globe + Intelligence Briefs"]
        MemUI["Memory & Visual Memories<br/>Webcam Face ID + Album"]
    end

    subgraph Main["Electron Main Process (electron/)"]
        IPC["Context-Isolated IPC Bridge<br/>(preload.js Allowlist)"]
        Markers["Local Prompt-Marker Expander<br/>(prompt-markers.js)"]
        Services["Core Services<br/>VisualMemory · VoiceID · FileMemory · WorldFeed · Startup"]
        VBM["VoiceBetaManager<br/>Session & Tool Orchestrator"]
    end

    subgraph Voice["Python Voice & Agent Engine (resources/stonic-voice/)"]
        Pipecat["Pipecat WebRTC Pipeline<br/>VAD + Smart Turn + Seamless STT + Gemini TTS"]
        ONNX["ONNX Speaker Engine<br/>(models/speaker.onnx · 256-dim)"]
        SDK["Claude Agent SDK<br/>PowerShell · Files · Visual · World · Gemini Relay"]
    end

    subgraph Remote["ARIAL Remote (apps/remote-pwa + services/cf-relay)"]
        PWA["Mobile PWA<br/>QR Pairing + ECDSA P-256"]
        CF["Cloudflare Workers +<br/>Durable Objects Relay"]
    end

    UI <--> IPC
    IPC <--> Services
    IPC <--> VBM
    VBM --> Markers
    VBM <-->|HTTP + Stdout JSON| Voice
    Pipecat <--> ONNX
    Pipecat <--> SDK
    Main <-->|Authenticated WebSocket| CF
    CF <--> PWA
```

---

## 🧠 Core Capabilities

### 1. Dual Voice Intelligence (`New` & `Classic` Modes)
- **New Mode (Real-Time WebRTC + Agent SDK):** Low-latency Pipecat audio pipeline (`resources/stonic-voice/server.py`) with Silero VAD, Local Smart Turn v3, Seamless Gemini STT, expressive Gemini TTS (`Charon` / `Aoede`), and live tool execution (`PowerShell`, file tools, screen control, clipboard, media, web search, Visual Hub).
- **Classic Mode:** Gemini Live real-time voice paired with background Claude Agent SDK task execution (`/work/task`).
- **Push-to-Talk & Hands-Free:** Supports continuous conversation mode, system-wide Push-to-Talk hotkeys, and Floating desktop bar mode.

### 2. ONNX Voice Recognition & Speaker Filtering
- Powered locally by **`models/speaker.onnx`** (`resources/stonic-voice/stonic_voice/voice_id.py` + `voice_worker.py`), extracting 80-bin log-mel filterbank **256-dimensional speaker embeddings**.
- **Enrollment & Multi-Speaker Profiles (`electron/services/voice-id.js`):** Enroll your own voice plus family/guests with granular permissions (`canWork` and `canKnow`).
- **Live Pipeline Filtering (`stonic_voice/people.py`):** Taps raw microphone frames in real time (`_PeopleTap`), verifies speaker identity before LLM dispatch, and enforces your **Unknown Speaker** policy (`Ignore` silently drops unrecognized voices; `Talk to them` keeps conversation open).

### 3. Unified Workspace: `Schedule | Visual Hub | Gesture`
- **Visual Hub (`visual.py`):** Generates complete, self-contained interactive HTML5/SVG blueprints, telemetry dashboards, comparisons, and explanations directly inside a sandboxed live frame.
- **Schedule & Voice Reminders (`schedules.py`):** Create one-time or recurring reminders by voice (*"In 10 minutes, remind me to stretch"*, *"Every morning at 9, tell me the news"*).
- **Gesture Control (`gesture-control.js` & `gesture-motor.js`):** Hands-free webcam hand-tracking for cursor movement, scrolling, media controls, and ARIAL summon gestures.

### 4. Your World & Live Web Search
- **3D Interactive Globe + Daily Intelligence Brief (`world.py`):** Reads your local memory notes, runs focused live web searches (`electron/services/web-search.js`), and renders geotagged brief cards pinned to a 3D globe alongside live **GDELT DOC 2.0** global headlines (`world-feed.js`).

### 5. Persistent Memory, Visual Memories & Face Lock
- **Visual Memories (`electron/services/visual-memory.js`):** Capture your face via webcam (`faceEnroll` / `faceStatus` / `faceForget`), store photos with stories and thumbnails, and run on-device multi-frame face identification (`face-identify`).
- **File Memory (`electron/services/file-memory/`):** Structured local `/memories` Markdown knowledge base with `SOUL.md` & `MEMORY.md`.
- **BM25 Chat Recall (`chat-history.js` & `chat-index.js`):** Persistent JSONL chat history with cursor pagination and cross-session auto-recall.
- **Face Lock (`facelock-core.js` & `facelock-manager.js`):** Local facial verification gate for sensitive PC and remote actions.

### 6. Holographic Characters & 78 AI Languages
- **10 Built-in Characters (`electron/services/active-character.js`):** `ARIAL`, `Partner`, `Best Friend`, `Assistant`, `Listener`, `Soulmate`, `Jarvis`, `Boyfriend`, `Bro`, and `Mentor` with customizable avatar styles (`waves`, `bob`, `silk`).
- **78 AI Languages (`electron/services/ai-language.js`):** Converse naturally in English, Roman Urdu, Hindi, Arabic, and 70+ languages while keeping desktop menus in English.

---

## 🔑 AI Engine & Local Prompt Architecture

ARIAL operates **100% locally in BYOK (Bring Your Own Keys) mode** with encrypted key storage (`electron/services/key-store.js`) and a built-in **Local Prompt-Marker Expander** (`electron/services/prompt-markers.js`) + **Gemini Relay** (`stonic_voice/gemini_relay.py`):

| Provider | Supported Roles |
| :--- | :--- |
| **Google Gemini** | Voice STT/TTS (`gemini-3.8-live`, `gemini-3.8-flash-tts`), Agent & Visual/World reasoning via local `gemini_relay.py`, Google Search grounding |
| **Anthropic Claude** | Native Claude Agent SDK brain, Visual Hub designer, Your World intelligence, and tool execution |
| **OpenRouter** | Multi-model routing (Claude models for full Agent SDK, general models for chat & vision) |
| **Groq** | High-speed LLM inference |
| **Windows SAPI** | Offline fallback speech synthesis (`desktop/remote/tts.js`) |

---

## 📱 ARIAL Remote

Control, chat, manage notes/to-dos, and start live calls with your PC from any phone via the installable PWA at **[`arial-remote.alfaazkhan3617.workers.dev`](https://arial-remote.alfaazkhan3617.workers.dev)**:

- **Single-Use Cryptographic QR Pairing (`desktop/remote/pairing.js`):** ECDSA P-256 device keys + HMAC-validated pairing + 6-digit SAS verification in **Settings → ARIAL Remote**.
- **Bidirectional SQLite Sync (`desktop/remote/sync-store.js`):** Real-time sync for chats, notes, tasks, routines, and characters without cloud accounts.
- **Granular Permission Gate (`desktop/remote/permissions.js`):** Independent toggles for screen view, input control, file transfer, clipboard sync, system control, and AI execution.

---

## 📂 Repository Structure

```text
ARIAL-REA/
├── apps/remote-pwa/              # React + TypeScript + Vite mobile Remote PWA
├── desktop/remote/               # Remote coordinator, pairing, permissions, SQLite sync, SAPI TTS
├── dist/                         # Desktop renderer bundle, CSS, WASM, audio & onboarding assets
├── docs/                         # Architecture & protocol documentation
├── electron/
│   ├── main.js                   # Main entrypoint, static server, & lifecycle bootstrap
│   ├── preload.js                # Context-isolated IPC allowlist bridge (electronAPI)
│   ├── main/
│   │   ├── bootstrap/            # Local BYOK initialization & data directory setup
│   │   ├── ipc/                  # Domain IPC handlers (auth, chat, voice-id, visual-memory, startup, remote)
│   │   └── shared/               # Canonical ARIAL identity & path helpers
│   └── services/                 # Core backend services (voice-beta-manager, prompt-markers, visual-memory, etc.)
├── packages/protocol/            # Shared remote envelope schemas & binary chunk framing
├── resources/
│   ├── public/                   # App icons & carved-stone logo assets
│   └── stonic-voice/             # Python Pipecat + Claude Agent SDK + ONNX speaker engine & worker
├── scripts/                      # Release manifest & SHA-256 checksum generator
├── services/
│   ├── cf-relay/                 # Cloudflare Workers + Durable Objects relay
│   └── free-relay/               # Local/tunnel Node WebSocket relay fallback
├── tests/                        # Automated Node test suites
├── electron-builder.json         # Windows x64 NSIS, Portable & unpacked build config
├── package.json                  # Scripts, dependencies & v3.1.28 metadata
└── run.bat                       # One-click Windows launcher
```

---

## 🚀 Quick Start

### Prerequisites
- **Windows 10 / 11 (x64)**
- **Node.js 20+** and **npm**
- **Python 3.11** (bundled in packaged builds under `resources/voice-runtime`)

### Run from Source
Double-click [`run.bat`](run.bat) or run in PowerShell:

```powershell
npm install
npm start
```

Verify headless boot:

```powershell
npx electron . --dry-run
```

---

## 📦 Building for Windows

```powershell
# Unpacked portable directory (release/win-unpacked/ARIAL.exe)
npm run pack

# Full Windows installers (NSIS Setup + Portable .exe)
npm run dist
npm run dist:nsis
npm run dist:portable

# Generate release manifest & SHA-256 checksums
npm run release:manifest
```

---

## ✅ Testing & Verification

```powershell
# Core unit & integration test suite (64 tests across 14 suites)
npm test

# Parity & protocol test suites
node --test tests/stonic-parity-features.test.js tests/arial-remote-clone.test.js tests/spec-pack-compliance.test.js
```

---

## 🔒 Privacy, Security & License

- **100% Local-First:** Voice embeddings (`voice-id.json`), face templates (`visual_memories/`), chat logs, notes, and encrypted API keys stay on your Windows machine.
- **Zero Cloud Lock-In:** No required sign-in, no telemetry beacons, and no subscription paywalls.
- **Community:** Subscribe and join the community at **[@TezBuilds](https://www.youtube.com/@TezBuilds)**.
- **Website:** **[arialai.vercel.app](https://arialai.vercel.app)**
- **License:** [MIT License](LICENSE) © 2026 **Alfaaz Khan**.
