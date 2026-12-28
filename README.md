# ARIAL — OS Gen 1

**ARIAL** is a 100% free, local-first Windows AI desktop companion and mobile remote assistant created by **Alfaaz Khan**. It combines a holographic desktop interface, real-time voice conversation, PC automation, persistent local memory, and a zero-cost cloud-relayed mobile PWA (**ARIAL Remote**).

- **Latest Release:** [GitHub Releases](https://github.com/alfaazkhanofficial/Arial/releases)
- **Live ARIAL Remote PWA:** `https://arial-remote.alfaazkhan3617.workers.dev`

---

## Key Capabilities & Architecture

### 1. Desktop Application (`electron/` & `dist/`)
- **Holographic Workspace (`ARIAL Gen 1`):**
  - **New Mode & Classic Mode:** Switch between real-time conversational voice mode and classic text/voice interaction, plus a compact **Floating** desktop bar.
  - **First-Run Onboarding Wizard ([`dist/assets/arial-onboarding.js`](dist/assets/arial-onboarding.js)):** 4-step setup scanning system hardware, selecting a companion profile, configuring free BYOK API keys, and introducing ARIAL Remote.
  - **10 Holographic Characters ([`electron/services/active-character.js`](electron/services/active-character.js)):** Includes `ARIAL` (`Aoede`), `Partner`, `Best Friend`, `Assistant`, `Listener`, `Soulmate`, `Jarvis` (`Charon`), `Boyfriend`, `Bro`, and `Mentor` with customizable visual looks (`waves`, `bob`, `silk`).
  - **Visual Hub & Gesture Control:** Interactive visual generation and camera gesture triggers.
  - **Awareness & Wake Triggers:** Optional desktop awareness, wake-word, double-clap detection, and global **Push-to-Talk** shortcut across any Windows app.
  - **Face Lock (`electron/services/`):** Local-only webcam facial authentication (no photos uploaded or stored remotely) that locks sensitive PC execution until unlocked on the PC.
  - **File Memory (`electron/services/file-memory/`):** Persistent local memory under `/memories` (`MEMORY.md` and structured notes) stored in the user's data directory.
  - **Tutorials & AI Engine Guide ([`electron/main/ipc/tutorial-handlers.js`](electron/main/ipc/tutorial-handlers.js)):** Includes an AI-narrated 1280×720 motion-graphics guide hosted at `https://arial-remote.alfaazkhan3617.workers.dev/arial-ai-engine-guide.mp4` (with local fallback in `resources/videos/arial-ai-engine-guide.mp4`).

---

### 2. Bring Your Own Free Keys (BYOK) & AI Engine
ARIAL requires **no paid subscription** and stores API keys locally on the PC:
- **Google Gemini:** Voice (`gemini-3.8-live`, `gemini-3.8-flash-tts`, `gemini-2.5-flash-preview-tts`), Brain (`gemini-3.5-flash-lite`, `gemini-3.8-flash`), Web Search, and Vision/Screen Automation.
- **OpenRouter:** Screen control (`computer-manager.js`), awareness, and multi-model routing.
- **Anthropic Claude:** Optional high-reasoning brain provider.
- **Windows SAPI Offline Fallback ([`desktop/remote/tts.js`](desktop/remote/tts.js)):** Automatic gender-matched local `System.Speech` WAV synthesis whenever Gemini TTS quota is exhausted or offline.

---

### 3. ARIAL Remote (`apps/remote-pwa/` & `desktop/remote/`)
Control and talk to your PC from any Android or iOS phone as an installable PWA:
- **Fixed Permanent Relay (`services/cf-relay/`):** Hosted free on Cloudflare Workers + Durable Objects (`PcRelay`) at `https://arial-remote.alfaazkhan3617.workers.dev`.
- **Single-Use QR Pairing & ECDSA Identity:**
  - PC generates a QR link (`https://arial-remote.alfaazkhan3617.workers.dev/pair#pc=...&s=...&k=...`) with HMAC verification and a 6-digit SAS confirmation code.
  - Phone signs WebSocket challenges with a WebCrypto ECDSA P-256 keypair stored in IndexedDB.
- **Real-Time Voice Calls & Camera Vision:**
  - Adaptive RMS VAD + `SpeechRecognition` + `MediaRecorder` (`audio/webm`) capture.
  - Hardware mic track gating & echo-tail cooldown (`380–650 ms`) prevent ARIAL Remote from listening or responding to its own speaker output.
  - Gesture-unlocked Web Audio `AudioContext` playback for `call.audio` WAV responses over the WebSocket `relay.ctrl` channel.
  - Camera photo capture & gallery upload directly during live calls or chat.
- **Live PC Execution (`desktop/remote/brain.js`):**
  - Multi-turn Gemini function calling for `run_pc_command` (PowerShell/CMD), `computer_screen_task` (GUI screen agent), `manage_todos_notes`, `manage_memory`, and `web_search`.
- **Bidirectional Sync (`desktop/remote/sync-store.js`):**
  - SQLite-backed (`better-sqlite3`) real-time sync for **To-do List**, **Notes** (including pinned/focus states), **Routines**, and **Chat History** between Desktop and Mobile.

---

### 4. Auto-Updater & Packaging (`electron-builder.json`, `scripts/`)
- **Staged Auto-Updater (`electron-updater` + `resources/app-update.yml`):** Configured for `https://github.com/alfaazkhanofficial/Arial/releases/latest/download` with HTTPS enforcement and downgrade protection.
- **Windows Installers (`release/`):**
  - NSIS Setup (`ARIAL Setup <version>.exe` + `.blockmap`)
  - Portable (`ARIAL-Portable-<version>.exe`)
  - Release metadata (`latest.yml`, `latest-pc.json`, `SHA256SUMS.txt` via `npm run release:manifest`)

---

## Project Structure

```text
C:\ARIAL-REA
├── apps/
│   └── remote-pwa/           # React + TypeScript + Vite installable mobile PWA
├── desktop/
│   └── remote/               # PC coordinator, brain, TTS, pairing, sync-store, chat-bridge
├── dist/                     # Desktop Electron renderer bundle, onboarding, & local assets
├── docs/                     # Remote architecture, spec pack, and deployment docs
├── electron/                 # Main process, preload, IPC handlers, & core services
├── packages/
│   └── protocol/             # Shared envelope validation & binary file-chunk framing
├── resources/                # Packaged icons, updater config, voice sidecar, & media
├── scripts/                  # Release manifest generator (SHA256SUMS, latest-pc.json)
├── services/
│   ├── cf-relay/             # Cloudflare Worker + Durable Object permanent relay
│   └── free-relay/           # Standalone local/tunnel Node WebSocket relay fallback
├── tests/                    # Unit & integration suites (identity, remote, updater, clone)
├── electron-builder.json     # Windows NSIS & Portable packaging configuration
└── package.json              # Scripts, dependencies, and app metadata
```

---

## Development & Verification

### Run Desktop App Locally
```powershell
npm install
npm start
```

### Build & Deploy ARIAL Remote PWA + Cloudflare Relay
```powershell
cd apps/remote-pwa
npm run build
cd ../../services/cf-relay
npx wrangler deploy
```

### Run Test Suites
```powershell
node --test tests/arial-remote-clone.test.js
npm test
```

### Build Windows Installers & Release Manifest
```powershell
npm run dist
npm run release:manifest
```
