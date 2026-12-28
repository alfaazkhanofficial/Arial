# ARIAL Remote — System Architecture

## 1. System Context & Responsibility Boundaries
- **ARIAL Desktop (`electron/main.js`, `electron/services/remote-server.js`):** Authoritative host for AI provider keys, `VoiceBetaManager`, `ComputerManager`, `FileMemoryService`, `active-character.js`, and capability authorization.
- **ARIAL Remote (`android-remote/`):** Native Kotlin + Jetpack Compose companion. Captures voice/text/camera/files, plays streamed PC voice chunks (`AudioTrack` / `MediaPlayer`), renders live PC hologram video (`TextureView` + `MediaPlayer`), and persists device credentials in `EncryptedSharedPreferences`.

## 2. Pairing & Token Lifecycle
1. Desktop generates a 5-minute single-use 8-character pairing code (`POST /api/pair/claim`).
2. QR contains only `http://<lan-ip>:5174/?pair=<code>&v=1` (zero permanent secrets).
3. Claiming issues a revocable `ar_tok_*` bearer token (stored as SHA-256 hash in `remote-devices.json`).
4. Revocation (`remote:revoke-device` / `remote:revoke-all` / `/api/unpair`) deletes the hash and closes active WebSockets with code `4003`.

## 3. Canonical Event & Audio Flow
- **Requests:** Android `voice:turn` / `chat` -> `RemoteServer` -> `mainWindow` (`mobile:prompt` with `wake: true`) -> `K3` -> `VoiceBetaManager` (`new` mode) or `FEe` (`classic` mode).
- **Responses:** `remote:pc-delta` -> `ai-delta` (live text); `remote:pc-response` -> `_streamPcVoiceChunks` -> `audio-chunk` + `ai-response`.
- **Hologram:** `GET /hologram/{waves|bob|silk}.mp4` with HTTP `Range` (`206 Partial Content`) streaming.
