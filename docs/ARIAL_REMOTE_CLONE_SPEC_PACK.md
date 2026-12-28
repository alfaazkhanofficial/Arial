# ARIAL Remote — Complete Stonic AI Remote Parity & Clone Specification Pack

**Date:** 2026-12-22  
**Target Project:** `C:\ARIAL-REA` (ARIAL Desktop + ARIAL Remote)  
**Reference Product:** **Stonic AI Remote** by **Inventor Usman** (`stonicai.com`, `inventorusman.com`)  
**Purpose:** Complete, build-ready engineering & UI/UX specification to clone the exact Stonic AI Remote experience for **ARIAL Remote**, matched pixel-for-pixel in rhythm, visual language, and live PC synchronization, branded strictly as **ARIAL**.

---

## 1. Deep Research Summary: Inventor Usman's Stonic AI & Stonic Remote

### 1.1 Product Philosophy
- **PC-First Architecture:** Stonic AI is a Windows desktop application (`Windows 10/11 64-bit`) where the AI character, memory, files, and computer-control hands live inside a cinematic sci-fi HUD.
- **Role of the Phone (Stonic Remote):**
  > *"Once Stonic AI is running on your PC, your phone becomes part of it. Stonic Remote lets you call your own Stonic from your phone and talk through your earbuds, wherever you are. Your character, your memory, the same one that lives on your PC."*
- **Official Honest Notes (`stonicai.com`):**
  1. **Setup:** Configured inside the desktop app under **Settings → Stonic Remote** (in ARIAL: **Settings → ARIAL Remote**).
  2. **PC Requirement:** Your Windows PC must be on with the desktop app open and signed in / paired.
  3. **Connectivity:** Uses direct P2P/LAN where possible and falls back to an encrypted relay (Cloudflare in Stonic's hosted service) when direct routing is unavailable.
  4. **Foreground Call Rule:** *"Keep the call screen open on your phone while you talk."*
  5. **Privacy & Zero Recording:** Calls are **not recorded** (`"We keep no recordings."`). Personal files, chat history, memory, and Face Lock remain locally on the Windows PC.
  6. **No Third-Party APKs:** Stonic AI warns against fake third-party APKs; for ARIAL Remote, we ship an official first-party Android companion (`com.arial.remote`) built directly from `C:\ARIAL-REA`.

### 1.2 Verified Feature Timeline (`stonicai.com/changelog` & `releases`)
| Version | Date | Verified Remote & Companion Capabilities |
|---|---|---|
| **v1.0.57** | Sep 2026 | Introduced **Mobile Remote & Cloud Plans**: pair phone once via QR from `Settings → Remote`, talk/chat from phone, send files, switch characters, keep the same conversation synced across PC and phone, unified dark UI. |
| **v3.1.24** | Nov 17, 2026 | Signed Windows app/installer, Smart App Control compatibility, PC task reliability fixes. |
| **v3.1.25** | Nov 24, 2026 | **In-call Camera Photo Sharing** (snap & send photo from phone camera straight to character during a remote call), **Visual Memories**, **Awareness Notifications** (alerts sent to phone when away from PC, while staying quiet during calls and avoiding private windows/password managers), manual audio input/output device selection. |
| **v3.1.29** | Dec 19, 2026 | **Voice Recognition Speaker Separation** + remote call audio reliability fixes (phone mic works independently even when PC mic is muted). |

---

## 2. Exact Visual & UI Specification (Matched to Desktop & `stonic-mobile-call.png`)

### 2.1 Shared Design Tokens (Extracted from ARIAL Desktop `dist/assets/index-kfjNSnLC.css`)
Mobile and Desktop **must share the exact same visual identity**:
- **Void / Background:** `#000000` (`--j-void`) with subtle `#050A0F` radial center glow (`rgba(0, 229, 255, 0.065)`) and `34dp` cyan grid lines (`rgba(0, 229, 255, 0.04)`).
- **Glass Surfaces:** `#0B141B` (`--j-panel`), `#0C1720` (`--iron-panel`), `#101F2B` (`--iron-panel2`), `#081019` (`--iron-well`).
- **Borders:** `rgba(0, 229, 255, 0.10)` (`--panel-border`), `rgba(140, 210, 236, 0.14)` (`--iron-line`).
- **Accents:** `#00E5FF` (`--j-cyan`), `#00FFA3` (`--j-green`), `#8CD2EC` (`--iron-ice`), `#E7B563` (`--iron-amber`), `#FF4545` (coral red End button).
- **Typography:** `#E6F2F8` primary, `#A9C3D2` secondary, `#5E7887` muted; `Monospace` for timers, `PC LINK`, and status pills; bold uppercase `6sp` letter-spaced wordmark (`A R I A L` or active character name).

### 2.2 Screen Architecture (Voice-Call-First — NO Cluttered Admin Dashboard)
Do **not** build an 8-tile Android grid dashboard. Match Stonic Remote's 3-surface structure:

1. **Surface 1 — Pairing Screen (Unpaired State):**
   - Same dark grid canvas + `PC LINK` / `00:00` header + centered hologram orb + `A R I A L` wordmark.
   - Guidance: `"Open Settings → ARIAL Remote on your PC to pair"`.
   - Primary CTA: **Scan QR Code on PC** (`ScanContract` camera scanner, permission requested on tap).
   - Fallback: **PC IP:Port** + **8-character pairing code** + **Connect to PC** button.

2. **Surface 2 — Main Call / Companion Screen (Paired State — Exact Reference Match):**
   - **Top-Left:** Status dot (`#00E5FF` connected, `#E7B563` connecting/reconnecting, `#FF4545` offline) + `PC LINK` (`11sp` monospace, `2sp` letter spacing) + paired PC name (`ARIAL — Windows`).
   - **Top-Right:** Monospaced call timer (`00:09`) + subtle icon buttons for **Synced PC Drawer** (`VOICE | NOTES | AVATAR | FILES`) and **Settings**.
   - **Centerpiece:** Live **Holographic Character Orb** (`250dp`) streaming `/hologram/{waves|bob|silk}.mp4` from the PC inside a circular frame with 48 rotating radial tick marks and state-reactive cyan glow.
   - **Below Hologram:** Bold uppercase wordmark (`A R I A L` or active character name), live state dot + label (`Ready on PC`, `Listening`, `Thinking`, `Speaking`, `Working on PC`, `Muted`, `PC Offline`), and **23-bar dotted cyan waveform** (`DottedWave`) driven by real mic RMS / playback state.
   - **Bottom (During Active Call):**
     - Outlined pill: **Audio Route Selector** (`Speaker` / `Earbuds` / `Earpiece` / `Audio Off`) + compact circular **Camera** button (captures photo -> **Preview + Cancel/Send** dialog -> PC vision).
     - Helper text: `"Keep this screen open during the call."`
     - Three `62dp` circular action buttons: **Mute** (mic icon), **Pocket** (lock icon, dims screen & requires double-tap to unlock), **End** (`#FF4545` coral red crossed-phone icon).
   - **Bottom (Standby / Not in Call):**
     - Single prominent cyan pill CTA: **Call ARIAL** (disabled with honest status if PC is offline).
     - Honest note: `"Your phone reaches ARIAL on your PC. Keep ARIAL open on Windows."`

3. **Surface 3 — Desktop-Matched Sync Drawer (`VOICE | NOTES | AVATAR | FILES`):**
   - Mirrors Desktop's right-hand `VOICE | NOTES` panel:
     - **VOICE:** Exact synchronized PC conversation (`YOU` & active character), live `ai-delta` streaming, `New` conversation button, photo attachment button, and `Type to ARIAL Voice…` input bar.
     - **NOTES:** Shared PC Notes & To-Dos with search, add, toggle completion (revision-checked `409`), and delete.
     - **AVATAR:** All **10 preserved characters** (`female_girlfriend`..`male_mentor`, `Aoede`/`Charon` voices) + `waves` / `bob` / `silk` hologram look selector synced live with Desktop.
     - **FILES:** SHA-256 verified Phone ↔ PC file transfers (blocking executable extensions `.exe`, `.bat`, `.ps1`, etc.).

---

## 3. Existing Desktop Bridge Contract (`C:\ARIAL-REA`)

The Windows Electron host (`electron/services/remote-server.js`, port `5174`, `PROTOCOL_VERSION = 1`) already implements the authoritative backend:
- **Pairing:** `POST /api/pair/claim` (15-min TTL single-use 8-char code, 20 req/min/IP rate limit, returns revocable `ar_tok_*` bearer token). Desktop UI (`ZUe` in `dist/assets/index-arial.js`) auto-regenerates expiring QR codes.
- **WebSocket (`/ws?token=...`):**
  - Inbound commands: `voice:turn`, `chat`, `voice:hangup`, `conversation:new`, `computer:run`, `computer:stop`, `permissions:set`, `cancel`, `ping`.
  - Outbound live events: `authenticated` (full desktop snapshot), `ai-thinking`, `agent-state`, `task-state`, `ai-delta`, `audio-chunk` (sentence-chunked PC voice synthesized via `VoiceBetaManager.getRemoteVoiceProfile()`), `ai-response`, `character-sync`, `mode-sync`, `notes-sync`, `session-sync`, `transfer-complete`, `token-revoked`, `server-shutdown`.
- **HTTP Endpoints:** `/api/health`, `/api/status`, `/api/characters`, `/api/character`, `/api/notes` (`GET`/`POST`/`PUT`/`DELETE`), `/api/files/upload`, `/api/files/list`, `/api/files/download`, `/api/vision/analyze`, `/api/audio/:id`, `/hologram/{waves|bob|silk}.mp4`.

---

## 4. Security, Privacy & Non-Negotiable Rules
1. **PC Is the Sole Brain:** Phone never embeds AI provider keys or runs a separate AI model. All requests wake the PC's active agent (`K3` with `wake: true` -> `VoiceBetaManager` in `new` mode or `FEe` in `classic` mode).
2. **Voice Fidelity:** Phone plays PC-generated audio chunks (`Aoede` / `Charon` matching `VoiceBetaManager.getRemoteVoiceProfile()`) via `AudioFocusRequest` + `AudioDeviceCallback` — never impersonating ARIAL with Android TTS.
3. **Credential Safety:** QR codes contain only `http://<lan-ip>:5174/?pair=<code>&v=1` (no permanent secret). Tokens are stored in Android Keystore (`AES/GCM/NoPadding`) and SHA-256 hashed on Desktop (`remote-devices.json`).
4. **Cross-Network Limitation:** Local LAN Wi-Fi (`http://` / `ws://`) works out of the box; internet cellular access requires external TLS (`https://` / `wss://`) + TURN/relay infrastructure (documented in `docs/ARIAL_REMOTE_DEPLOYMENT.md`).
