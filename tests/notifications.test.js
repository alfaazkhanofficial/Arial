'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const { DesktopNotificationManager } = require('../desktop/remote/notifications');

function toB64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromB64Url(str) {
  const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  return Buffer.from(b64 + pad, 'base64');
}

function hkdf(salt, ikm, info, len) {
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));
}

function decryptAes128GcmRfc8291(encryptedBuf, uaPrivKey, uaPubRaw, authSecret) {
  const salt = encryptedBuf.subarray(0, 16);
  const rs = encryptedBuf.readUInt32BE(16);
  assert.ok(rs >= 18);
  const idlen = encryptedBuf[20];
  assert.equal(idlen, 65);
  const asPubRaw = encryptedBuf.subarray(21, 21 + idlen);
  const ciphertextAndTag = encryptedBuf.subarray(21 + idlen);

  const asPubSpkiHeader = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
  const asPubKey = crypto.createPublicKey({ key: Buffer.concat([asPubSpkiHeader, asPubRaw]), format: 'der', type: 'spki' });

  const sharedSecret = crypto.diffieHellman({ privateKey: uaPrivKey, publicKey: asPubKey });
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPubRaw, asPubRaw]);
  const ikm = hkdf(authSecret, sharedSecret, keyInfo, 32);

  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  const tag = ciphertextAndTag.subarray(ciphertextAndTag.length - 16);
  const enc = ciphertextAndTag.subarray(0, ciphertextAndTag.length - 16);
  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(tag);
  const padded = Buffer.concat([decipher.update(enc), decipher.final()]);
  // Remove RFC 8188 delimiter (0x02 followed by zero padding)
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end -= 1;
  assert.equal(padded[end], 0x02);
  return padded.subarray(0, end).toString('utf8');
}

test('RFC 8291 WebPush encryption + RFC 8292 VAPID JWT round-trip verification', async () => {
  const webpush = await import('../services/cf-relay/src/webpush.js');

  // Generate P-256 VAPID keys in uncompressed public + raw 32-byte private (pkcs8 or raw)
  const vapidPair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const vapidJwk = vapidPair.privateKey.export({ format: 'jwk' });
  const vapidPubRaw = Buffer.concat([
    Buffer.from([0x04]),
    fromB64Url(vapidJwk.x),
    fromB64Url(vapidJwk.y),
  ]);
  const vapidPublicB64 = toB64Url(vapidPubRaw);
  const vapidPrivateB64 = vapidJwk.d;

  const { Authorization } = await webpush.buildVapidHeaders({
    endpoint: 'https://fcm.googleapis.com/fcm/send/example-token',
    subject: 'mailto:test@arial.local',
    publicKeyB64: vapidPublicB64,
    privateKeyB64: vapidPrivateB64,
  });

  assert.match(Authorization, /^vapid t=[^,]+, k=/);

  // Verify VAPID JWT ES256 signature with VAPID public key
  const jwt = Authorization.match(/vapid t=([^,]+),/)[1];
  const [hB64, pB64, sB64] = jwt.split('.');
  const header = JSON.parse(fromB64Url(hB64).toString('utf8'));
  const claims = JSON.parse(fromB64Url(pB64).toString('utf8'));
  assert.equal(header.alg, 'ES256');
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.sub, 'mailto:test@arial.local');

  const sigValid = crypto.verify(
    'sha256',
    Buffer.from(`${hB64}.${pB64}`, 'utf8'),
    { key: vapidPair.publicKey, dsaEncoding: 'ieee-p1363' },
    fromB64Url(sB64)
  );
  assert.equal(sigValid, true);

  // Generate browser subscriber keys and decrypt RFC 8291 ciphertext
  const uaPair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const uaJwk = uaPair.publicKey.export({ format: 'jwk' });
  const uaPubRaw = Buffer.concat([Buffer.from([0x04]), fromB64Url(uaJwk.x), fromB64Url(uaJwk.y)]);
  const authSecret = crypto.randomBytes(16);

  const payload = JSON.stringify({
    eventId: 'ev-123',
    type: 'task_finished',
    title: 'ARIAL finished',
    body: 'Report ready to review.',
    route: '/?page=tasks',
  });

  const encrypted = await webpush.encryptWebPushPayload({
    payloadText: payload,
    p256dhB64: toB64Url(uaPubRaw),
    authB64: toB64Url(authSecret),
  });

  const decryptedText = decryptAes128GcmRfc8291(Buffer.from(encrypted), uaPair.privateKey, uaPubRaw, authSecret);
  assert.equal(decryptedText, payload);

  // sendWebPush delivers valid Authorization + Urgency + aes128gcm body and detects 410 gone
  let capturedReq = null;
  const okRes = await webpush.sendWebPush({
    subscription: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/example-token',
      p256dh: toB64Url(uaPubRaw),
      auth: toB64Url(authSecret),
    },
    payload: { eventId: 'ev-1', title: 'Hi', body: 'Hello' },
    vapidPublicKey: vapidPublicB64,
    vapidPrivateKey: vapidPrivateB64,
    vapidSubject: 'mailto:test@arial.local',
    urgency: 'high',
    topic: 'approval-1',
    fetchImpl: async (url, init) => {
      capturedReq = { url, init };
      return { status: 201 };
    },
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.gone, false);
  assert.equal(capturedReq.init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(capturedReq.init.headers.Urgency, 'high');
  assert.equal(capturedReq.init.headers.Topic, 'approval-1');

  const goneRes = await webpush.sendWebPush({
    subscription: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/stale-token',
      p256dh: toB64Url(uaPubRaw),
      auth: toB64Url(authSecret),
    },
    payload: { eventId: 'ev-2', title: 'Hi', body: 'Gone' },
    vapidPublicKey: vapidPublicB64,
    vapidPrivateKey: vapidPrivateB64,
    vapidSubject: 'mailto:test@arial.local',
    fetchImpl: async () => ({ status: 410 }),
  });
  assert.equal(goneRes.ok, false);
  assert.equal(goneRes.gone, true);
});

test('Worker isInQuietHours, hiddenPreviewText, ECDSA verifyEcdsa & computeNextReminderDue work accurately', async () => {
  const { isInQuietHours, hiddenPreviewText, verifyEcdsa, computeNextReminderDue } = await import('../services/cf-relay/src/push-helpers.js');

  assert.equal(isInQuietHours(Date.UTC(2027, 0, 1, 23, 0), { enabled: false, start: '22:00', end: '07:00', tzOffsetMin: 0 }), false);
  // 23:00 UTC inside 22:00 -> 07:00
  assert.equal(isInQuietHours(Date.UTC(2027, 0, 1, 23, 0), { enabled: true, start: '22:00', end: '07:00', tzOffsetMin: 0 }), true);
  // 06:30 UTC inside 22:00 -> 07:00
  assert.equal(isInQuietHours(Date.UTC(2027, 0, 2, 6, 30), { enabled: true, start: '22:00', end: '07:00', tzOffsetMin: 0 }), true);
  // 07:30 UTC outside 22:00 -> 07:00
  assert.equal(isInQuietHours(Date.UTC(2027, 0, 2, 7, 30), { enabled: true, start: '22:00', end: '07:00', tzOffsetMin: 0 }), false);
  // 17:00 UTC is 22:30 IST (+330) -> inside 22:00 -> 07:00 local
  assert.equal(isInQuietHours(Date.UTC(2027, 0, 1, 17, 0), { enabled: true, start: '22:00', end: '07:00', tzOffsetMin: 330 }), true);
  // 17:00 UTC is 12:00 EST (-300) -> outside 22:00 -> 07:00 local
  assert.equal(isInQuietHours(Date.UTC(2027, 0, 1, 17, 0), { enabled: true, start: '22:00', end: '07:00', tzOffsetMin: -300 }), false);

  // Lock-screen hidden preview contains no private task payload details
  assert.ok(!hiddenPreviewText('approval_needed').includes('secret'));
  assert.match(hiddenPreviewText('approval_needed'), /Approval needed/i);

  // ECDSA SPKI + IEEE-P1363 HTTP canonical auth verification
  const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spkiB64Url = toB64Url(kp.publicKey.export({ format: 'der', type: 'spki' }));
  const canonical = 'GET:/api/notifications:pc-1:dev-1:1798799000000';
  const sigB64Url = toB64Url(crypto.sign('sha256', Buffer.from(canonical), { key: kp.privateKey, dsaEncoding: 'ieee-p1363' }));
  assert.equal(await verifyEcdsa(spkiB64Url, canonical, sigB64Url), true);
  assert.equal(await verifyEcdsa(spkiB64Url, `${canonical}-tampered`, sigB64Url), false);

  const dayMs = 24 * 60 * 60 * 1000;
  const due0 = 1_700_000_000_000;
  assert.equal(computeNextReminderDue({ schedule: 'once', due_at: due0 }, due0 + 100), null);
  assert.equal(computeNextReminderDue({ schedule: 'daily', due_at: due0 }, due0 + 100), due0 + dayMs);
  assert.equal(computeNextReminderDue({ schedule: 'weekly', due_at: due0 }, due0 + 100), due0 + 7 * dayMs);
});

test('DesktopNotificationManager persists offline queue, deduplicates, honors toggles, and flushes on reconnect', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-notif-test-'));
  try {
    const relay = new EventEmitter();
    relay.connected = false;
    relay.sent = [];
    relay.send = (msg) => {
      if (!relay.connected) return false;
      relay.sent.push(msg);
      return true;
    };

    const pairing = {
      remoteEnabled: true,
      devices: [{ deviceId: 'phone-1', name: 'Pixel' }],
      isRemoteEnabled() { return this.remoteEnabled; },
      listDevices() { return this.devices; },
    };

    const mgr1 = new DesktopNotificationManager({ userDataDir: tmpDir, relay, pairing });

    // 1. Offline enqueue -> persisted cleanly on disk
    const res1 = mgr1.enqueueEvent({
      eventId: 'task-1',
      eventType: 'task_finished',
      title: 'Build complete',
      body: 'Done in 14s',
      route: '/?page=tasks',
    });
    assert.equal(res1.queued, true);
    assert.equal(relay.sent.length, 0);

    // 2. Duplicate eventId blocked
    const dup = mgr1.enqueueEvent({
      eventId: 'task-1',
      eventType: 'task_finished',
      title: 'Build complete',
      body: 'Duplicate',
    });
    assert.equal(dup.duplicate, true);
    mgr1.stop();

    // 3. Recreate manager from disk -> queue survives restart and flushes when relay connects
    const relay2 = new EventEmitter();
    relay2.connected = false;
    relay2.sent = [];
    relay2.send = (msg) => {
      if (!relay2.connected) return false;
      relay2.sent.push(msg);
      return true;
    };
    const mgr2 = new DesktopNotificationManager({ userDataDir: tmpDir, relay: relay2, pairing });
    assert.equal(mgr2.getUiState().queueLength, 1);

    relay2.connected = true;
    relay2.emit('status', { connected: true });
    assert.equal(relay2.sent.length, 1);
    assert.equal(relay2.sent[0].type, 'notify.emit');
    assert.equal(relay2.sent[0].eventId, 'task-1');

    // 4. Ack removes from queue and records recent history
    mgr2.handleAck({ eventId: 'task-1', deliveredCount: 1 });
    assert.equal(mgr2.getUiState().queueLength, 0);
    assert.equal(mgr2.getUiState().recent.length, 1);
    assert.equal(mgr2.getUiState().recent[0].deliveredCount, 1);

    // 5. Type toggle skips disabled category
    mgr2.setPreferences({ types: { pc_alert: false } });
    const skipped = mgr2.enqueueEvent({
      eventId: 'pc-1',
      eventType: 'pc_alert',
      title: 'Battery',
      body: 'Switched to battery',
    });
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.reason, 'disabled_on_pc');

    // 6. Test notification bypasses toggle cleanly when paired & remote enabled
    const testRes = mgr2.sendTestNotification();
    assert.equal(testRes.ok, true);
    assert.equal(testRes.relayConnected, true);

    mgr2.stop();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
