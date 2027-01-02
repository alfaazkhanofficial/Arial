'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');

const { createEnvelope, validateEnvelope, encodeFileChunk, decodeFileChunk } = require('../packages/protocol/src');
const { FreeRelayServer, FREE_STUN_SERVERS } = require('../services/free-relay/server');
const { PcIdentityStore, toBase64Url, sha256Base64Url, computeSixDigitSas } = require('../desktop/remote/identity');
const { PairingManager } = require('../desktop/remote/pairing');
const { RemotePermissionGate } = require('../desktop/remote/permissions');
const { RemoteFileInbox } = require('../desktop/remote/file-inbox');
const { RemoteSyncStore } = require('../desktop/remote/sync-store');
const { RemoteRoutinesStore } = require('../desktop/remote/routines-store');

function genEc() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const pub = toBase64Url(publicKey);
  return { pub, privateKey, id: sha256Base64Url(pub).slice(0, 22) };
}

function sign(priv, payload) {
  const s = crypto.createSign('SHA256');
  s.update(payload);
  s.end();
  return toBase64Url(s.sign({ key: priv, dsaEncoding: 'ieee-p1363' }));
}

test('Protocol & Binary Framing: validates envelopes and 16 KB chunks', () => {
  const env = createEnvelope('chat.send', { text: 'hello' });
  assert.equal(validateEnvelope(env).ok, true);
  assert.equal(validateEnvelope({ ...env, type: 'unknown.x' }).code, 'unsupported');
  const chunk = encodeFileChunk('tx-1', 7, Buffer.from('arial'));
  const decoded = decodeFileChunk(chunk);
  assert.equal(decoded.transferId, 'tx-1');
  assert.equal(decoded.seq, 7);
  assert.equal(decoded.data.toString('utf8'), 'arial');
});

test('FreeRelayServer + Pairing + Polling + Holograms: end-to-end free flow', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-clone-'));
  const srv = new FreeRelayServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', pwaDistDir: path.resolve('apps/remote-pwa/dist') });
  const { url } = await srv.start();
  try {
    const idStore = new PcIdentityStore({ userDataDir: tmp });
    const pcId = idStore.getOrCreate();
    const pm = new PairingManager({ userDataDir: tmp, identityStore: idStore, remoteHost: url });

    // 1. Hologram video & STUN endpoint
    const turn = await fetch(`${url}/v1/turn`, { method: 'POST' }).then((r) => r.json());
    assert.deepEqual(turn.iceServers, FREE_STUN_SERVERS);
    const holo = await fetch(`${url}/hologram/waves.mp4`);
    assert.equal(holo.status, 200);

    // 2. PC authenticates to relay
    const wsUrl = url.replace('http://', 'ws://');
    const pcWs = new WebSocket(`${wsUrl}/v1/pc/${pcId.pcId}/ws?role=pc`);
    await new Promise((resolve) => {
      pcWs.on('message', (raw) => {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'auth.challenge') {
          pcWs.send(JSON.stringify({ type: 'auth.response', publicKey: pcId.publicKeySpki, nonce: msg.nonce, signature: idStore.sign(`pc:pc:${msg.nonce}`) }));
        } else if (msg.type === 'presence' && msg.online) resolve();
      });
    });

    // 3. Open pairing window & verify phone request + matching 6-digit SAS + /status polling
    const session = pm.createPairingSession();
    const secret = Buffer.from(new URLSearchParams(new URL(session.qrUrl).hash.slice(1)).get('s').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    pcWs.send(JSON.stringify({ type: 'pair.open', pcId: pcId.pcId, pcPublicKey: pcId.publicKeySpki, ttlMs: 60_000 }));
    await new Promise((r) => setTimeout(r, 30));

    const phone = genEc();
    const hmac = toBase64Url(crypto.createHmac('sha256', secret).update(`${phone.pub}||${pcId.pcId}`).digest());

    const pendingBefore = await fetch(`${url}/v1/pair/${pcId.pcId}/status?deviceId=${phone.id}`).then((r) => r.json());
    assert.equal(pendingBefore.pending, true);

    const pairReqPromise = new Promise((resolve) => {
      pcWs.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.type === 'pair.request') resolve(m); });
    });

    const postRes = await fetch(`${url}/v1/pair/${pcId.pcId}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: phone.id, publicKey: phone.pub, name: 'Pixel', hmac }),
    });
    assert.equal(postRes.status, 202);
    const req = await pairReqPromise;

    const pcVerify = pm.verifyPairRequest(req);
    assert.equal(pcVerify.ok, true);
    assert.equal(pcVerify.sasCode, computeSixDigitSas(pcId.pcKeyHash, sha256Base64Url(phone.pub)));

    const resolved = pm.resolvePairing(true);
    assert.equal(resolved.approved, true);
    pcWs.send(JSON.stringify({ type: 'pair.result', approved: true, deviceId: phone.id, publicKey: phone.pub, name: 'Pixel' }));
    await new Promise((r) => setTimeout(r, 30));

    const statusAfter = await fetch(`${url}/v1/pair/${pcId.pcId}/status?deviceId=${phone.id}`).then((r) => r.json());
    assert.equal(statusAfter.pending, false);
    assert.equal(statusAfter.approved, true);

    pcWs.close();
  } finally {
    srv.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Safety, FileInbox & SyncStore: enforces FaceLock, sanitizes paths, and keeps conflicted copies', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-sec-'));
  try {
    const gate = new RemotePermissionGate({ userDataDir: tmp, isFaceLocked: () => true });
    assert.equal(gate.evaluate({ deviceId: 'd1', action: 'question' }).reason, 'Unlock ARIAL on your PC');

    const inbox = new RemoteFileInbox({ inboxDir: tmp });
    const data = Buffer.from('hello');
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    assert.equal(inbox.startOffer({ transferId: 't1', name: '..\\..\\report.pdf', size: data.length, mime: 'application/pdf', sha256: sha }).ok, true);
    assert.equal(inbox.writeChunk('t1', 0, data).ok, true);
    const done = inbox.complete('t1', sha);
    assert.equal(done.ok, true);
    assert.equal(done.name, 'report.pdf');

    const sync = new RemoteSyncStore({ dbPath: path.join(tmp, 'sync.db') });
    const now = Date.now();
    sync.pushItems([{ id: '1', kind: 'note', title: 'A', body: 'PC text', pinned: true, updated_at: now }], 'pc');
    const res = sync.pushItems([{ id: '1', kind: 'note', title: 'A', body: 'Phone text', pinned: true, updated_at: now + 500, base_rev: 0 }], 'phone');
    assert.equal(res.items.some((i) => i.title.includes('(Conflicted copy)') && i.body === 'PC text'), true);
    assert.equal(res.items.some((i) => i.id === '1' && i.pinned === true), true);
    sync.pushItems([{ id: 't-1', kind: 'todo', title: 'Rec', focus: true, recurrence: 'daily', updated_at: now }], 'phone');
    const pulled = sync.pullSince(0);
    const todoRow = pulled.items.find((i) => i.id === 't-1');
    assert.equal(todoRow?.focus, true);
    assert.equal(todoRow?.recurrence, 'daily');
    sync.close();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});


test('Routines & Multimodal chat.send: validates envelopes and fires scheduled daily/weekly routines', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-routine-'));
  try {
    // 1. Standard envelope 64 KB limit vs multimodal photo chat.send
    const bigPing = createEnvelope('ping', { blob: 'x'.repeat(80_000) });
    assert.equal(validateEnvelope(JSON.stringify(bigPing)).code, 'too_large');
    const photoChat = createEnvelope('chat.send', {
      text: 'Describe photo',
      attachments: [{ mime: 'image/jpeg', base64: 'a'.repeat(120_000) }],
    });
    assert.equal(validateEnvelope(JSON.stringify(photoChat)).ok, true);
    assert.equal(validateEnvelope(createEnvelope('automations.save', { item: { id: 'r1' } })).ok, true);

    // 2. Routines store + scheduler
    const ran = [];
    const store = new RemoteRoutinesStore({
      filePath: path.join(tmp, 'routines.json'),
      onRunRoutine: async (r) => { ran.push(r.id); },
    });
    store.save({ id: 'r-daily', name: 'Morning Brief', prompt: 'Brief', schedule: 'daily', runTime: '09:00', weekday: 1, status: 'active' });
    store.save({ id: 'r-paused', name: 'Paused', prompt: 'Skip', schedule: 'daily', runTime: '09:00', weekday: 1, status: 'paused' });
    assert.equal(store.list().length, 2);

    const due = new Date(2026, 11, 25, 9, 0, 0);
    await store.tick(due);
    await store.tick(due); // duplicate same-minute check must skip
    assert.deepEqual(ran, ['r-daily']);

    assert.equal(store.remove('r-paused'), true);
    assert.equal(store.list().length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});


test('Voice Call Turns, Camera Photos & WAV TTS: brain fallback, call.turn -> call.audio, and WAV header', async () => {
  const { GEMINI_FALLBACK_MODELS } = require('../desktop/remote/brain');
  const { wrapPcmAsWav } = require('../desktop/remote/tts');
  const { ArialRemoteCoordinator } = require('../desktop/remote');

  assert.equal(GEMINI_FALLBACK_MODELS[0], 'gemini-3.5-flash-lite');
  assert.equal(GEMINI_FALLBACK_MODELS.includes('gemini-2.5-flash'), false);

  const wav = wrapPcmAsWav(Buffer.alloc(100), 24000, 1, 16);
  assert.equal(wav.slice(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wav.slice(8, 12).toString('ascii'), 'WAVE');
  assert.equal(wav.length, 144);

  const bigCallTurn = createEnvelope('call.turn', {
    text: 'What is in this photo?',
    attachments: [{ mime: 'image/jpeg', base64: 'x'.repeat(120_000) }],
  });
  assert.equal(validateEnvelope(JSON.stringify(bigCallTurn)).ok, true);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-voice-turn-'));
  let coord;
  try {
    coord = new ArialRemoteCoordinator({
      userDataDir: tmp,
      useFreeRelay: false,
      runBrain: async ({ text, attachments, voiceMode }) => {
        assert.equal(voiceMode, true);
        assert.equal(attachments.length, 1);
        return `I see your photo for: ${text}`;
      },
      synthesizeVoice: async (txt) => ({
        audioBase64: wrapPcmAsWav(Buffer.alloc(64)).toString('base64'),
        mimeType: 'audio/wav',
        voiceSource: 'test-tts',
      }),
    });
    const sent = [];
    coord.pairing.setRemoteEnabled(true);
    coord.pairing.state.devices.push({ deviceId: 'dev-1', publicKey: 'k', name: 'Phone', pairedAt: 1, lastSeen: 1 });
    coord.sendToDevice = (_devId, type, payload) => sent.push({ type, payload });

    await coord.handleControlMessage('dev-1', JSON.stringify(bigCallTurn));
    assert.equal(sent.some((m) => m.type === 'call.state' && m.payload.state === 'thinking'), true);
    assert.equal(sent.some((m) => m.type === 'chat.done' && m.payload.text.includes('I see your photo')), true);
    const audioEvt = sent.find((m) => m.type === 'call.audio');
    assert.equal(Boolean(audioEvt && audioEvt.payload.audioBase64 && audioEvt.payload.voiceSource === 'test-tts'), true);
  } finally {
    try { coord?.stop(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('PC Task Execution & MIME Normalization: shell runner, ComputerManager Gemini BYOK, and audio/webm MIME', async () => {
  const { normalizeMime } = require('../desktop/remote/brain');
  const { ComputerManager } = require('../electron/services/computer-manager');
  const { createWindowsShellRun, toExecResult } = require('../electron/services/shell-runner');

  assert.equal(normalizeMime('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(normalizeMime('IMAGE/JPEG; charset=utf-8'), 'image/jpeg');

  const comp = new ComputerManager({ prewarm: false });
  comp._getDefaultOrKey = () => null;
  comp._getDefaultGeminiKey = () => 'AIza_test_gemini_key';
  const cfgRes = comp.configure({ mode: 'byok' });
  assert.equal(cfgRes.ok, true);
  const resolved = comp._resolvedConfig();
  assert.equal(resolved.apiUrl, 'https://generativelanguage.googleapis.com/v1beta/openai');
  assert.equal(resolved.plannerModel, 'gemini-3.5-flash-lite');
  assert.equal(resolved.groundingModel, 'gemini-3.5-flash-lite');
  comp.shutdown();

  const { promise } = createWindowsShellRun({ command: 'Write-Output "ARIAL_SHELL_OK"', timeoutMs: 10_000 });
  const execRes = toExecResult(await promise);
  assert.equal(execRes.success, true);
  assert.equal(execRes.stdout.includes('ARIAL_SHELL_OK'), true);

  // Verify call.audio bypasses WebRTC DataChannel bridge (>60KB SCTP safety) and uses relay
  const { ArialRemoteCoordinator } = require('../desktop/remote');
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-audio-route-'));
  let coord2;
  try {
    coord2 = new ArialRemoteCoordinator({ userDataDir: tmp2, useFreeRelay: false });
    let bridgeCount = 0;
    let relayCount = 0;
    coord2.rtcReadyDevices.add('dev-rtc');
    coord2.bridge.sendToBridge = () => { bridgeCount += 1; return true; };
    coord2.relay.connected = true;
    coord2.relay.send = () => { relayCount += 1; };

    coord2.sendToDevice('dev-rtc', 'pong', {});
    coord2.sendToDevice('dev-rtc', 'call.audio', { text: 'Hello', audioBase64: 'x'.repeat(80_000), mimeType: 'audio/wav' });
    assert.equal(bridgeCount, 1);
    assert.equal(relayCount, 1);
  } finally {
    try { coord2?.stop(); } catch {}
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test('Remote PWA Parity: routine run history, spoken chat flag, and built PWA artifacts', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-pwa-parity-'));
  try {
    const store = new RemoteRoutinesStore({ filePath: path.join(tmp, 'routines.json') });
    store.save({ id: 'r1', name: 'Morning Brief', prompt: 'Summarize day', schedule: 'daily', runTime: '09:00', weekday: 1, status: 'active' });
    store.recordRun('r1', { status: 'done', text: 'All clear today.' });
    // Updating routine config should preserve recorded run history
    store.save({ id: 'r1', name: 'Morning Brief', prompt: 'Summarize day + weather', schedule: 'daily', runTime: '08:30', weekday: 1, status: 'active' });
    const [r1] = store.list();
    assert.equal(r1.runCount, 1);
    assert.equal(r1.runs.length, 1);
    assert.equal(r1.runs[0].text, 'All clear today.');

    const { RemoteChatBridge } = require('../desktop/remote/chat-bridge');
    const chat = new RemoteChatBridge({ chatsPath: path.join(tmp, 'chats.json') });
    const conv = chat.appendMessage('c-voice', 'user', 'Hello', { spoken: true });
    assert.equal(conv.messages[0].spoken, true);

    const swSrc = fs.readFileSync(path.resolve('apps/remote-pwa/dist/sw.js'), 'utf8');
    assert.match(swSrc, /SKIP_WAITING/);
    assert.match(swSrc, /reach=1/);
    assert.equal(fs.existsSync(path.resolve('apps/remote-pwa/dist/index.html')), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
