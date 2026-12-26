# ARIAL OS Gen 1

**ARIAL** is a 100% free, local-first Windows AI desktop companion and mobile remote assistant created by **Alfaaz Khan**.  
No sign-in, no subscriptions, and no paywalls — bring your own free API key (Google Gemini or OpenRouter) and everything runs directly on your machine.

- **Releases & Auto-Updates:** https://github.com/alfaazkhanofficial/Arial/releases
- **ARIAL Remote PWA (Fixed Mobile URL):** https://arial-remote.alfaazkhan3617.workers.dev

---

## Key Features

- **First-Run Onboarding Wizard (`ARIAL OS Gen 1`)**: Automatic hardware scan (`CPU`, `RAM`, `OS`, `Display`), companion persona selection, encrypted API key setup, and one-click ARIAL Remote activation.
- **Voice Assistant & Live Calls**: Real-time desktop voice pipeline (`voice-runtime` + `stonic-voice`) plus mobile WebRTC / Cloudflare Relay voice calls with adaptive VAD, `gemini-3.8-flash-tts` / free Windows SAPI WAV synthesis, and camera photo understanding.
- **PC Task & Screen Automation**: Executes Windows PowerShell/CMD actions (`shell-runner.js`), GUI mouse/keyboard automation (`computer-manager.js` with Gemini OpenAI-compat & OpenRouter support), persistent memory vault (`/memories/`), and live web search from both Desktop and ARIAL Remote.
- **Bidirectional Cross-Sync (No Cloud Account Needed)**: To-do lists and Notes sync directly between ARIAL Desktop and ARIAL Remote over end-to-end encrypted SQLite (`remote_sync.db`) via the permanent Cloudflare Worker relay (`https://arial-remote.alfaazkhan3617.workers.dev`).
- **Auto-Updater (`electron-updater`)**: Configured against `https://github.com/alfaazkhanofficial/Arial/releases/latest/download` with HTTPS enforcement and downgrade protection.
- **Privacy & Biometric FaceLock**: DPAPI-encrypted local key storage (`key-store.js`) and webcam FaceLock gating for remote PC actions.

---

## Quick Start (End Users)

1. Download the latest Windows installer (`ARIAL Setup *.exe`) or portable binary (`ARIAL-Portable-*.exe`) from:  
   **https://github.com/alfaazkhanofficial/Arial/releases**
2. Launch **ARIAL** and complete the **4-step Onboarding**:
   - Enter your name and review your system scan.
   - Choose a companion character (`Assistant`, `Girlfriend`, `Bestie`, `Jarvis`, `Mentor`, `Bro`).
   - Paste a free **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey) (and optionally an OpenRouter key).
   - Enable **ARIAL Remote**.
3. On your phone, open **Settings → ARIAL Remote** on your PC, scan the QR code, or install `https://arial-remote.alfaazkhan3617.workers.dev` to your Home Screen.

---

## Development & Release Build

### Prerequisites
- Node.js `>= 22`
- Bundled/local runtimes in `resources/voice-runtime` and `resources/computer-runtime` (already included in workspace)

### Run Locally
```powershell
npm install
npm start
```

### Run Test Suites
```powershell
npm test
node --test tests/arial-remote-clone.test.js
```

### Build Windows Installer & Release Manifest
```powershell
# 1. Build Remote PWA assets (if modified)
cd apps/remote-pwa
npm run build
cd ../..

# 2. Build Windows NSIS installer + Portable executable into release/
npm run dist

# 3. Generate SHA256SUMS.txt and latest-pc.json in release/
npm run release:manifest
```

Upload the generated artifacts from `release/` (`ARIAL Setup *.exe`, `ARIAL-Portable-*.exe`, `latest.yml`, `*.blockmap`, `SHA256SUMS.txt`, `latest-pc.json`) to **https://github.com/alfaazkhanofficial/Arial/releases**.

---

## Architecture Overview

| Component | Path | Purpose |
| --- | --- | --- |
| Desktop Main Process | `electron/main.js` | Window lifecycle, IPC handlers, updaters, managers |
| Preload Bridge | `electron/preload.js` | Strict context-isolated IPC allowlist |
| Desktop UI & Onboarding | `dist/index.html`, `dist/assets/arial-onboarding.js` | Desktop HUD, Settings, Notes/Todos, Onboarding |
| Remote Coordinator | `desktop/remote/` | E2EE pairing, `call.turn` voice/photo brain, WAV TTS, SQLite sync |
| Remote PWA | `apps/remote-pwa/` | Installable mobile web app hosted on Cloudflare Workers |
| Cloudflare Worker Relay | `services/cf-relay/` | Permanent free relay (`Durable Object` + static PWA assets) |
| Auto-Updater | `electron/services/arial-updater.js`, `resources/app-update.yml` | GitHub Releases auto-update check & install |
