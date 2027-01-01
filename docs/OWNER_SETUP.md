# ARIAL Closed-App Notifications — Owner Setup Guide

## 1. Prerequisites
- **Cloudflare account (Free Plan)** with `wrangler` authenticated (`npx wrangler login` inside `services/cf-relay`).
- **ARIAL Desktop** running on Windows and **ARIAL Remote PWA** deployed on HTTPS (`https://arial-remote.alfaazkhan3617.workers.dev`).

## 2. Generate & Set VAPID Secrets (Never Commit to Git)
Run once to generate a P-256 VAPID keypair and upload the 3 secrets directly to Cloudflare Worker (`arial-remote`):

```powershell
cd services\cf-relay
node -e "const c=require('crypto'); const {publicKey,privateKey}=c.generateKeyPairSync('ec',{namedCurve:'prime256v1'}); const jwk=privateKey.export({format:'jwk'}); const pub=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url'); console.log('PUBLIC=' + pub); console.log('PRIVATE=' + jwk.d);"
```

Set the secrets on Cloudflare (paste each value when prompted — never commit `.env` or secret files):

```powershell
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
# Enter mailto:you@example.com for VAPID_SUBJECT
```

For local `wrangler dev` testing only (git-ignored): create `services/cf-relay/.dev.vars` (never commit!).

## 3. Build & Deploy
```powershell
npm --prefix apps/remote-pwa run build
pushd services\cf-relay
npx wrangler deploy
popd
```

## 4. Enable Closed-App Notifications on Phone

### Android (Chrome / Edge / Brave)
1. Open the deployed **ARIAL Remote** URL in Chrome and pair with your PC.
2. Tap **Install App** (or Chrome menu → **Add to Home screen / Install app**).
3. Open **Settings** (gear icon) → **Notifications** → tap **Enable notifications**, then tap **Allow** on the browser prompt.
4. Tap **Send test notification** to verify delivery over Web Push.
5. **Android Background & Battery Settings (important for closed-app delivery):**
   - Long-press the installed **ARIAL Remote** icon → **App info** → **Battery** → select **Unrestricted** (avoids OEM sleep killing background push wakeups).
   - Ensure Chrome / **ARIAL Remote** notifications are enabled under **App info → Notifications**, and **Do Not Disturb** is off (or configure Urgent override in ARIAL settings).

### iPhone / iPad (iOS 16.4+)
1. Open the deployed **ARIAL Remote** URL in **Safari**.
2. Tap the **Share** button (`□↑`) → scroll and tap **Add to Home Screen** → **Add**.
3. **Open ARIAL Remote from the Home Screen icon** (iOS Web Push only works inside the installed standalone Home Screen app, not inside regular Safari tabs).
4. Open **Settings** → **Notifications** → tap **Enable notifications** → tap **Allow**.
5. Tap **Send test notification** to verify lock-screen delivery.

## 5. Desktop Controls
In **ARIAL Desktop → Settings → ARIAL Remote**, you can:
- View connected relay status, paired device count, and pending offline retry queue.
- Toggle which PC event categories send push notifications (`Task finished`, `Task failed`, `Approval needed`, `Reminder`, `PC alert`).
- Click **Send PC Test Notification** to test the full PC → Relay → Phone Web Push path.
