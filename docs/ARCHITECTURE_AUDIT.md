# ARIAL Notifications Architecture Audit (Phase 0)

## 1. Folder Map
- `electron/` — Main Electron process (`electron/main.js`), preload IPC bridge (`electron/preload.js`), IPC handlers (`electron/main/ipc/`), core managers (`electron/services/`: `computer-manager.js`, `voice-beta-manager.js`, `awareness-manager.js`, `remote-server.js`).
- `desktop/remote/` — Cloud & LAN remote coordinator (`index.js`), ECDSA identity & pairing (`identity.js`, `pairing.js`), permission confirmation gate (`permissions.js`), Cloudflare WebSocket relay client (`relay-client.js`), SQLite sync store (`sync-store.js`), routines store (`routines-store.js`), AI brain (`brain.js`), voice TTS (`tts.js`).
- `services/cf-relay/` — Cloudflare Worker + Durable Object (`PcRelay` in `src/index.js`, `wrangler.jsonc`) serving both the `/v1/*` WebSocket/pairing relay and the built PWA static assets (`../../apps/remote-pwa/dist`).
- `apps/remote-pwa/` — React 19 + TypeScript + Vite phone companion PWA (`src/App.tsx`, `src/lib/crypto.ts`, `src/lib/webrtc.ts`, `src/components/`, `public/sw.js`, `public/manifest.webmanifest`).
- `packages/protocol/` — Versioned JSON protocol validator & schema (`src/index.js`, `schema/protocol.schema.json`).
- `dist/` — Built Electron desktop renderer assets (`dist/index.html`, `dist/assets/index-arial.js`, `dist/assets/index-BaUu-KaO.css`, additive `dist/assets/arial-v3128.js`).
- `tests/` — Node `node:test` test suites (`remote-server.test.js`, `arial-identity.test.js`, `arial-updater.test.js`, `remote-e2e-live.test.js`).

## 2. Run & Deploy Commands
- **Desktop app:** `npm start` (`electron .`) or `npm run dev`
- **Test suite:** `npm test`
- **Remote PWA build:** `npm --prefix apps/remote-pwa run build` (`tsc && vite build`)
- **Cloudflare Worker + PWA deploy:** `pushd services/cf-relay; npx wrangler deploy` (deploys to `https://arial-remote.alfaazkhan3617.workers.dev`)

## 3. Existing Relay Routes (`services/cf-relay/src/index.js`)
- `GET /health` — Worker health & free STUN list
- `POST /v1/turn` — ICE server list (`stun.l.google.com`, `stun.cloudflare.com`)
- `POST /v1/pair/:pcId` — Phone pairing request forwarded to PC WebSocket (max 5 attempts/session)
- `GET /v1/pair/:pcId/status?deviceId=...` — Phone polls pairing approval result
- `GET /v1/pc/:pcId/ws?role=pc|phone&deviceId=...` — WebSocket upgrade with ECDSA challenge-response (`auth.challenge` / `auth.response`)
- Static assets fallback (`env.ASSETS.fetch(request)`) serving `apps/remote-pwa/dist` with SPA fallback.

## 4. Pairing & Authentication
- Both PC (`PcIdentityStore`) and phone (`getOrCreateDeviceIdentity()` in IndexedDB `arial-remote-db`) generate **ECDSA P-256** keypairs.
- Pairing links carry `#pc=<pcId>&s=<secret>&k=<pcKeyHash>` and verify via HMAC-SHA256 + 6-digit SAS code + explicit user confirmation on PC.
- Paired devices are persisted in Durable Object SQLite `devices(device_id, pc_id, public_key, name, revoked, last_seen)` and PC JSON store (`remote-devices.json`).
- WebSocket authentication uses signed nonce challenge (`${role}:${deviceId}:${nonce}`). Revoked devices receive `device.revoked` and WebSocket code `4003`.

## 5. Message Types (`packages/protocol/schema/protocol.schema.json`)
- Signaling: `auth.challenge`, `auth.response`, `presence`, `signal.offer`, `signal.answer`, `signal.ice`, `pair.request`, `pair.result`, `device.revoked`, `relay.ctrl`, `error`.
- Control envelopes (`v: 1`, deduplicated by 500-entry `IdempotencyCache`): `hello`, `ping`, `pong`, `pc.state`, `chat.*`, `history.*`, `character.*`, `avatar.set`, `call.*`, `file.*`, `sync.*`, `confirm.request`, `confirm.response`, `automations.*`, `task.stop`.

## 6. Storage
- **Cloudflare Worker Durable Object SQLite:** `pc_identity`, `devices`, `pair_state`, `pair_results`.
- **Desktop (`%APPDATA%/ARIAL`):** `remote_sync.db` (SQLite notes/todos), `remote_routines.json`, `remote_pairing.json`, `remote_device_scopes.json`, `remote_audit.jsonl`.
- **Phone PWA (IndexedDB `arial-remote-db`):** `kv` (`device_identity`, `paired_pc`, `notes_cache`, `last_chat`, `routines_cache`, `char_cache`), `notes`, `outbox`.

## 7. Service Worker & PWA Manifest
- `apps/remote-pwa/public/sw.js` (registered as `/sw.js` in `apps/remote-pwa/src/main.tsx`): previously only handled `install`, `activate`, and GET cache-first/network-first `fetch` (skipping `/v1/` and `/hologram/`). Now extended with `push` and `notificationclick`.
- `apps/remote-pwa/public/manifest.webmanifest`: `display: "standalone"`, `start_url: "/"`, `scope: "/"`, `theme_color: "#000000"`, `background_color: "#000000"`, PNG icons at `/icon-192.png` and `/icon-512.png`.

## 8. Origin of Tasks, Approvals, Reminders, and PC Alerts
- **Tasks (`task_finished` / `task_failed`):**
  - `VoiceBetaManager._onWork` (`kind === 'done'`, `status === 'completed' | 'failed'`) in `electron/services/voice-beta-manager.js`.
  - `ComputerManager._broadcast` (`event === 'task_done'`, `status === 'done' | 'error'`) in `electron/services/computer-manager.js`.
  - `RemoteRoutinesStore` execution completion/failure in `desktop/remote/index.js`.
- **Approvals (`approval_needed`):**
  - `RemotePermissionGate.evaluate` & `createConfirmation` (`desktop/remote/permissions.js`) emitting `confirm.request` over `ArialRemoteCoordinator`.
- **Reminders (`reminder`):**
  - Previously `RemoteRoutinesStore` (`desktop/remote/routines-store.js`) only ticked on PC while desktop app was running. Moved/synced to Cloudflare Worker Durable Object SQLite `reminders` + `alarm()` so scheduled reminders fire even when PC is powered off.
- **PC Alerts (`pc_alert`):**
  - `AwarenessManager` lock/power events (`electron/services/awareness-manager.js`), `RemoteServer` / `ArialRemoteCoordinator` PC error/lock states, and manual desktop test alerts.
