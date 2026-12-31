'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');

const { ArialRemoteCoordinator, DEFAULT_FIXED_RELAY_URL } = require('../desktop/remote');
const { toBase64Url, sha256Base64Url, computeSixDigitSas } = require('../desktop/remote/identity');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'arial-e2e-live-'));
}

function createPhoneIdentity() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const publicKeySpki = spkiDer.toString('base64');
  const deviceId = sha256Base64Url(publicKeySpki).slice(0, 22);
  return {
    deviceId,
    publicKeySpki,
    sign(message) {
      const sig = crypto.sign('sha256', Buffer.from(String(message), 'utf8'), {
        key: privateKey,
        dsaEncoding: 'ieee-p1363',
      });
      return toBase64Url(sig);
    },
  };
}

function waitForEvent(emitter, eventName, predicate = () => true, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.removeListener(eventName, handler);
      reject(new Error(`Timeout waiting for ${eventName}`));
    }, timeoutMs);
    function handler(arg) {
      if (predicate(arg)) {
        clearTimeout(timer);
        emitter.removeListener(eventName, handler);
        resolve(arg);
      }
    }
    emitter.on(eventName, handler);
  });
}

test('Live E2E: ARIAL Remote PWA + Cloudflare Relay + ArialRemoteCoordinator full flow', { timeout: 60000 }, async (t) => {
  const dir = makeTempDir();
  const relayUrl = DEFAULT_FIXED_RELAY_URL;
  let activeChar = { characterId: 'female_girlfriend', look: 'waves' };
  let avatarEnabled = true;

  const coord = new ArialRemoteCoordinator({
    userDataDir: dir,
    useFreeRelay: false,
    relayUrl,
    isFaceLocked: () => false,
    runBrain: async ({ text }) => `E2E Reply: ${text}`,
    synthesizeVoice: async (text) => ({
      audioBase64: Buffer.from(`RIFF....WAVEfmt `).toString('base64'),
      mimeType: 'audio/wav',
      voiceSource: 'e2e-mock-wav',
      text,
    }),
    onSyncChanged: () => {},
    getCharacters: () => ({
      characters: [
        { id: 'female_girlfriend', name: 'Girlfriend', gender: 'female' },
        { id: 'male_jarvis', name: 'Jarvis', gender: 'male' },
      ],
      activeCharacterId: activeChar.characterId,
      look: activeChar.look,
    }),
    setCharacter: (payload) => {
      if (typeof payload === 'string') activeChar.characterId = payload;
      else if (payload) {
        if (payload.characterId) activeChar.characterId = payload.characterId;
        if (payload.look) activeChar.look = payload.look;
      }
      return { ...activeChar };
    },
    setAvatar: (enabled) => {
      avatarEnabled = Boolean(enabled);
    },
  });

  let phoneWs = null;
  t.after(() => {
    try { phoneWs?.close(); } catch {}
    try { coord.stop(); } catch {}
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  });

  // 1. Live Worker Health, PWA HTML & TURN STUN check
  const health = await fetch(`${relayUrl}/health`).then((r) => r.json());
  assert.equal(health.ok, true);

  const pwaHtml = await fetch(`${relayUrl}/`).then((r) => r.text());
  assert.match(pwaHtml, /ARIAL Remote/i);
  assert.match(pwaHtml, /assets\/index-.*\.js/);

  const turn = await fetch(`${relayUrl}/v1/turn`, { method: 'POST' }).then((r) => r.json());
  assert.equal(turn.ok, true);
  assert.ok(Array.isArray(turn.iceServers) && turn.iceServers.length > 0);

  // 2. Connect PC Coordinator to Live Relay
  coord.setRemoteEnabled(true);
  if (!coord.relay.connected) {
    await waitForEvent(coord.relay, 'status', (st) => st?.connected === true, 12000);
  }
  assert.equal(coord.relay.connected, true);

  // 3. Create Pairing Session & Open Pairing Window on Live Relay
  const session = coord.pairing.createPairingSession({ force: true });
  coord.relay.send({
    type: 'pair.open',
    pcId: session.pcId,
    pcPublicKey: coord.identity.getOrCreate().publicKeySpki,
    ttlMs: 120_000,
  });
  await new Promise((r) => setTimeout(r, 400));

  const parsedUrl = new URL(session.qrUrl);
  const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
  const pcId = hashParams.get('pc');
  const secret = hashParams.get('s');
  const pcKeyHash = hashParams.get('k');
  assert.equal(pcId, session.pcId);
  assert.ok(secret && pcKeyHash);

  // 4. Phone submits pair request with HMAC + ECDSA identity
  const phone = createPhoneIdentity();
  const secretBytes = Buffer.from(secret.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const hmac = toBase64Url(
    crypto.createHmac('sha256', secretBytes).update(`${phone.publicKeySpki}||${pcId}`).digest()
  );

  const pairRequestPromise = waitForEvent(coord.relay, 'pair-request', () => true, 10000);
  const pairResp = await fetch(`${relayUrl}/v1/pair/${encodeURIComponent(pcId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: phone.deviceId,
      publicKey: phone.publicKeySpki,
      name: 'E2E Pixel Phone',
      hmac,
    }),
  });
  assert.equal(pairResp.status, 202);
  await pairRequestPromise;

  // Verify SAS matches on both sides
  const pending = coord.pairing.activeSession?.pendingRequest;
  assert.ok(pending, 'PC should have pending pairing request');
  const phoneSas = computeSixDigitSas(pcKeyHash, sha256Base64Url(phone.publicKeySpki));
  assert.equal(pending.sasCode, phoneSas);

  // Regression: Settings UI calls createPairingSession({ force: false }) on remote:cloud-status;
  // it MUST NOT wipe pendingRequest before the user clicks Approve.
  coord.pairing.createPairingSession({ force: false });
  assert.ok(coord.pairing.activeSession?.pendingRequest, 'pendingRequest must survive non-forced createPairingSession');
  assert.equal(coord.pairing.activeSession.pendingRequest.deviceId, phone.deviceId);

  // 5. PC approves pairing & Phone polls /status
  const resolved = coord.pairing.resolvePairing(true);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.approved, true);
  coord.relay.send({
    type: 'pair.result',
    approved: true,
    deviceId: resolved.deviceId,
    publicKey: resolved.publicKey,
    name: resolved.name,
    pcName: coord.pairing.state.pcName,
  });

  let statusData = null;
  for (let i = 0; i < 15; i += 1) {
    statusData = await fetch(`${relayUrl}/v1/pair/${encodeURIComponent(pcId)}/status?deviceId=${encodeURIComponent(phone.deviceId)}`).then((r) => r.json());
    if (!statusData.pending) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal(statusData.pending, false);
  assert.equal(statusData.approved, true);

  // 6. Phone connects WebSocket & authenticates
  const wsBase = relayUrl.replace(/^http(s?):/, 'ws$1:');
  phoneWs = new WebSocket(`${wsBase}/v1/pc/${encodeURIComponent(pcId)}/ws?role=phone&deviceId=${encodeURIComponent(phone.deviceId)}`);

  const inbox = [];
  const waiters = [];
  phoneWs.on('message', (raw) => {
    const msg = JSON.parse(String(raw));
    if (msg.type === 'auth.challenge') {
      phoneWs.send(JSON.stringify({
        type: 'auth.response',
        nonce: msg.nonce,
        signature: phone.sign(`phone:${phone.deviceId}:${msg.nonce}`),
      }));
      return;
    }
    const unwrapped = msg.type === 'relay.ctrl' && msg.raw ? JSON.parse(msg.raw) : msg;
    inbox.push(unwrapped);
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      if (waiters[i].pred(unwrapped)) {
        const w = waiters.splice(i, 1)[0];
        clearTimeout(w.timer);
        w.resolve(unwrapped);
      }
    }
  });

  function nextMsg(pred, label = 'msg', timeoutMs = 10000) {
    const existingIdx = inbox.findIndex(pred);
    if (existingIdx >= 0) return Promise.resolve(inbox.splice(existingIdx, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${label}`)), timeoutMs);
      waiters.push({ pred, resolve, timer });
    });
  }

  function sendCtrl(type, payload = {}) {
    const env = {
      v: 1,
      id: crypto.randomUUID(),
      ts: Date.now(),
      replyTo: null,
      type,
      payload,
    };
    phoneWs.send(JSON.stringify({ type: 'relay.ctrl', targetDeviceId: 'pc', raw: JSON.stringify(env) }));
    return env.id;
  }

  const presence = await nextMsg((m) => m.type === 'presence' && m.role === 'pc' && m.online === true, 'pc presence');
  assert.equal(presence.online, true);

  // 7. Control Protocol E2E: hello, character.list, character.set (with look), avatar.set
  sendCtrl('hello', { role: 'phone', protocolVersion: 1, capabilities: ['voice', 'files', 'sync', 'automations'] });
  const pcState = await nextMsg((m) => m.type === 'pc.state', 'pc.state');
  assert.equal(pcState.payload.locked, false);

  sendCtrl('character.set', { characterId: 'male_jarvis', look: 'silk' });
  const charUpdated = await nextMsg((m) => m.type === 'character.set', 'character.set');
  assert.equal(charUpdated.payload.character.characterId, 'male_jarvis');
  assert.equal(charUpdated.payload.character.look, 'silk');

  sendCtrl('avatar.set', { enabled: false });
  const avUpdated = await nextMsg((m) => m.type === 'avatar.set', 'avatar.set');
  assert.equal(avUpdated.payload.enabled, false);
  assert.equal(avatarEnabled, false);

  // 8. Sync Push & Pull (Todo + Note)
  const noteId = crypto.randomUUID();
  sendCtrl('sync.push', {
    items: [{ id: noteId, kind: 'note', title: 'E2E Note', body: 'Hello from phone', updated_at: Date.now(), deleted_at: null }],
  });
  const syncChanged = await nextMsg((m) => m.type === 'sync.changed', 'sync.changed');
  assert.ok(syncChanged.payload.items.some((it) => it.id === noteId));

  // 9. Automations Save, Run, Delete
  const routineId = crypto.randomUUID();
  sendCtrl('automations.save', {
    item: { id: routineId, name: 'E2E Brief', prompt: 'Summarize day', schedule: 'daily', runTime: '09:00', status: 'active' },
  });
  const autoList = await nextMsg((m) => m.type === 'automations.list', 'automations.list');
  assert.ok(autoList.payload.items.some((r) => r.id === routineId));

  sendCtrl('automations.run', { id: routineId });
  const autoTrig = await nextMsg((m) => m.type === 'automations.triggered', 'automations.triggered');
  assert.equal(autoTrig.payload.id, routineId);
  assert.match(autoTrig.payload.text, /E2E Reply:/);

  sendCtrl('automations.delete', { id: routineId });
  const autoAfterDel = await nextMsg((m) => m.type === 'automations.list' && !m.payload.items.some((r) => r.id === routineId), 'automations.delete');
  assert.ok(autoAfterDel);

  // 10. Chat & History
  sendCtrl('chat.send', { text: 'Ping from E2E' });
  const chatDone = await nextMsg((m) => m.type === 'chat.done', 'chat.done');
  assert.match(chatDone.payload.text, /E2E Reply: Ping from E2E/);

  // 11. Voice Call Turn & End
  sendCtrl('call.start', { moveFromPc: false });
  await nextMsg((m) => m.type === 'call.ready', 'call.ready');
  sendCtrl('call.turn', { text: 'Hello on call' });
  const callAudio = await nextMsg((m) => m.type === 'call.audio', 'call.audio');
  assert.match(callAudio.payload.text, /E2E Reply: Hello on call/);
  assert.ok(callAudio.payload.audioBase64);
  sendCtrl('call.end', {});
  const callEnded = await nextMsg((m) => m.type === 'call.state' && m.payload.state === 'ended', 'call.ended');
  assert.equal(callEnded.payload.state, 'ended');

  // 12. File Upload over Relay
  const fileBytes = Buffer.from('ARIAL E2E FILE PAYLOAD');
  const sha = crypto.createHash('sha256').update(fileBytes).digest('hex');
  const transferId = crypto.randomUUID();
  sendCtrl('file.offer', { transferId, name: 'e2e_test.txt', size: fileBytes.length, mime: 'text/plain', sha256: sha });
  await nextMsg((m) => m.type === 'file.accept', 'file.accept');
  phoneWs.send(JSON.stringify({ type: 'relay.file_chunk', transferId, seq: 0, data: fileBytes.toString('base64') }));
  await nextMsg((m) => m.type === 'file.ack', 'file.ack');
  sendCtrl('file.complete', { transferId, sha256: sha });
  const fileDone = await nextMsg((m) => m.type === 'file.complete', 'file.complete');
  assert.equal(fileDone.payload.sha256, sha);

  // 13. Revoke device & verify phone gets device.revoked
  coord.pairing.revokeDevice(phone.deviceId);
  coord.relay.send({ type: 'device.revoke', deviceId: phone.deviceId });
  const revoked = await nextMsg((m) => m.type === 'device.revoked', 'device.revoked');
  assert.equal(revoked.deviceId, phone.deviceId);
});
