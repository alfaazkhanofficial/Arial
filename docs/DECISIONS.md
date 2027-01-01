# ARIAL Notifications — Architectural Decisions

## 1. Device Authentication on `/api/*` Notification & Push Routes
- **Spec:** Section 4 specifies `POST|DELETE /api/push/subscriptions`, `GET|PUT /api/push/preferences`, `POST /api/push/test`, and `GET /api/notifications` using existing paired-device auth.
- **Codebase reality:** Existing `RemoteServer` (LAN port `5174`) uses bearer tokens, while the Cloudflare Worker (`services/cf-relay/src/index.js`) authenticates paired phones using **P-256 ECDSA** keypairs registered in Durable Object SQLite `devices` (`device_id`, `pc_id`, `public_key`, `revoked`).
- **Decision:** Authenticate all `/api/push/*`, `/api/notifications*`, and `/api/reminders*` requests on the Cloudflare Worker using signed ECDSA headers (`X-ARIAL-PC-ID`, `X-ARIAL-Device-ID`, `X-ARIAL-Timestamp`, `X-ARIAL-Signature`), verifying against `devices` (`revoked = 0`) and rejecting clock skew > 5 minutes. Unpaired or revoked devices receive `401`/`403` and cannot read or subscribe.

## 2. Web Push Library on Cloudflare Workers (Zero Cost, WebCrypto Only)
- **Spec:** Section 3 requires *"Use a Web Push library that runs on Workers (WebCrypto)"* and Section 0 requires *"Zero cost: free tiers only"*.
- **Decision:** Implement an audited, self-contained RFC 8291 (`aes128gcm`) + RFC 8292 (VAPID `ES256` JWT) module (`services/cf-relay/src/webpush.js`) using Cloudflare Workers' native `crypto.subtle` (`ECDH`, `ECDSA`, `HMAC`, `AES-GCM`, `HKDF`-equivalent HMAC extract/expand). Avoids Node-only npm `web-push` dependencies and runs with zero external cost or Worker bundle bloat.

## 3. Worker-Side Reminder Scheduling vs. PC Routines
- **Spec:** Section 3 requires *"Reminders are scheduled in the Worker (SQLite-backed Durable Object alarms), so they fire with the PC off."*
- **Codebase reality:** Existing `RemoteRoutinesStore` runs only on PC while Electron is open.
- **Decision:** Add a `reminders` SQLite table + `alarm()` handler inside `PcRelay` Durable Object (`services/cf-relay/src/index.js`), backed by `GET|POST|DELETE /api/reminders` and WebSocket sync (`reminders.sync`), while keeping existing `RemoteRoutinesStore` intact for AI PC routines.

## 4. Events ARIAL Actually Produces (No Invented Events)
- **Wired events:**
  1. `task_finished` — `VoiceBetaManager` (`kind === 'done'`, `status === 'completed'`), `ComputerManager` (`event === 'task_done'`, `status === 'done'`), and `RemoteRoutinesStore` completion.
  2. `task_failed` — `VoiceBetaManager` (`kind === 'done'`, `status === 'failed'`), `ComputerManager` (`event === 'task_done'`, `status === 'error'`).
  3. `approval_needed` — `RemotePermissionGate.createConfirmation` (`confirm.request`) in `ArialRemoteCoordinator`.
  4. `reminder` — Scheduled Worker Durable Object SQLite `reminders` firing via `alarm()`, plus PC routine triggers.
  5. `pc_alert` — `AwarenessManager` lock/power events, PC lock/offline error notices, and real desktop test alerts.
- **Missing / Not emitted as standalone push events:**
  - Classic Gemini Live conversational turns do not emit separate background task completion alerts unless they invoke a PC work task (`VoiceBetaManager` or `ComputerManager`).
  - Raw desktop voice/chat transcripts are not pushed as notifications unless an explicit task, approval, reminder, or PC alert triggers.

## 5. Styling & Inline Style Compliance
- **Spec:** Section 5 requires *"Use only audited variables and classes. No hardcoded colors or inline styles."*
- **Decision:** Add semantic helper classes inside `apps/remote-pwa/src/styles.css` strictly referencing existing CSS custom properties (`--j-cyan`, `--j-green`, `--j-amber`) and audited surface tokens; avoid inline `style={{...}}` and new hex colors in all new notification components, and integrate desktop notification settings directly into the existing **Settings → ARIAL Remote** tab using existing desktop Settings classes.
