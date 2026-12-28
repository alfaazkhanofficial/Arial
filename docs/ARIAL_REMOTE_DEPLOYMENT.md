# ARIAL Remote — Deployment & Network Guide

## 1. Local LAN Mode (Bundled)
- **Desktop Port:** TCP `5174` (configurable via `ARIAL_REMOTE_PORT`).
- **Requirements:** Windows PC and Android phone on the same Wi-Fi/LAN subnet; Windows Firewall must allow inbound TCP `5174` for `ARIAL` / Electron on Private networks.
- **Build Commands:**
  - Desktop tests: `npm test`
  - Android unit tests & APKs: `gradle testDebugUnitTest assembleDebug assembleRelease --no-daemon` in `android-remote/`

## 2. Cross-Network Internet Mode (External Infrastructure Required)
Plain `ws://` and `http://` must **never** be exposed directly to the public internet. To enable cellular-to-PC access outside your LAN:
1. Terminate **HTTPS / WSS (TLS 1.2+)** at a reverse proxy or authenticated tunnel/relay (`ARIAL_REMOTE_RELAY_URL`).
2. Provision a **TURN/STUN** server (`ARIAL_REMOTE_TURN_URL`) with short-lived credentials for restrictive NATs.
3. Keep all AI provider keys (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, etc.) strictly on the Windows PC or authenticated backend — never in the Android APK.
