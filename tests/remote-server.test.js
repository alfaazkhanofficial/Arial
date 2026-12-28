'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { WebSocket } = require('ws');
const { RemoteServer, sha256, PROTOCOL_VERSION } = require('../electron/services/remote-server');

describe('ARIAL Remote Server & Live Bridge', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-remote-test-'));
  let server;
  let baseUrl;

  after(async () => {
    if (server) server.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves /api/health with protocol version and no secrets', async () => {
    server = new RemoteServer({ userDataDir: tmpDir, port: 0 });
    const status = await server.start();
    assert.equal(status.running, true);
    baseUrl = `http://127.0.0.1:${status.port}`;

    const res = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(res.ok, true);
    assert.equal(res.v, PROTOCOL_VERSION);
    assert.equal(res.app, 'ARIAL');
  });

  it('rejects unauthenticated requests to protected endpoints', async () => {
    const r = await fetch(`${baseUrl}/api/status`);
    assert.equal(r.status, 401);
  });

  it('supports single-use QR pairing, blocks replay, and rejects expired codes', async () => {
    const info = server.createPairingSession();
    assert.match(info.pairingCode, /^[A-F0-9]{8}$/);
    const claim = await fetch(`${baseUrl}/api/pair/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: info.pairingCode, deviceName: 'Pixel Compose' }),
    }).then((r) => r.json());
    assert.equal(claim.ok, true);
    assert.ok(claim.deviceToken.startsWith('ar_tok_'));

    const replay = await fetch(`${baseUrl}/api/pair/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: info.pairingCode }),
    });
    assert.equal(replay.status, 401);

    const expired = server.createPairingSession(-1000);
    const expRes = await fetch(`${baseUrl}/api/pair/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: expired.pairingCode }),
    });
    assert.equal(expRes.status, 401);
  });

  it('authenticates WebSocket, deduplicates commands, syncs notes/characters, and enforces revocation', async () => {
    const info = server.createPairingSession();
    const claim = await fetch(`${baseUrl}/api/pair/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: info.pairingCode, deviceName: 'WS Phone' }),
    }).then((r) => r.json());
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${claim.deviceToken}` };

    const ws = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws?token=${encodeURIComponent(claim.deviceToken)}`);
    const msgs = [];
    await new Promise((resolve) => {
      ws.on('message', (raw) => {
        const m = JSON.parse(String(raw));
        msgs.push(m);
        if (m.type === 'authenticated') resolve();
      });
    });
    assert.equal(msgs[0].success, true);
    assert.equal(msgs[0].desktop.v, PROTOCOL_VERSION);

    ws.send(JSON.stringify({ type: 'command', requestId: 'dup_1', action: 'status' }));
    const res1 = await new Promise((resolve) => ws.once('message', (r) => resolve(JSON.parse(String(r)))));
    assert.equal(res1.ok, true);

    ws.send(JSON.stringify({ type: 'command', requestId: 'dup_1', action: 'status' }));
    const res2 = await new Promise((resolve) => ws.once('message', (r) => resolve(JSON.parse(String(r)))));
    assert.equal(res2.deduplicated, true);

    // Shared Notes CRUD & conflict detection
    const created = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Buy milk', content: '2L', isTodo: true }),
    }).then((r) => r.json());
    assert.equal(created.ok, true);
    assert.equal(created.note.revision, 1);

    const conflict = await fetch(`${baseUrl}/api/notes/${created.note.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ completed: true, expectedRevision: 99 }),
    });
    assert.equal(conflict.status, 409);

    const updated = await fetch(`${baseUrl}/api/notes/${created.note.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ completed: true, expectedRevision: 1 }),
    }).then((r) => r.json());
    assert.equal(updated.ok, true);
    assert.equal(updated.note.revision, 2);

    // Character & look sync
    const chars = await fetch(`${baseUrl}/api/characters`, { headers }).then((r) => r.json());
    assert.equal(chars.ok, true);
    assert.ok(chars.characters.length > 0);
    await fetch(`${baseUrl}/api/character`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ characterId: 'female_assistant', look: 'bob' }),
    });
    assert.ok(msgs.some((m) => m.type === 'character-sync' && m.look === 'bob'));

    // Revocation
    const revokedPromise = new Promise((resolve) => ws.on('close', (code) => resolve(code)));
    server.revokeDevice(claim.deviceId);
    assert.equal(await revokedPromise, 4003);
  });

  it('verifies SHA-256 uploads, capability registry, and PC task execution', async () => {
    let ranTask = null;
    const capServer = new RemoteServer({
      userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'arial-cap-test-')),
      port: 0,
      allowHeadlessFallback: true,
      getComputerManager: () => ({
        runTask: async ({ task }) => { ranTask = task; return { ok: true, taskId: 'cu-1' }; },
        waitFor: async () => ({ status: 'completed', summary: 'Opened Notepad and typed ARIAL Live Test.' }),
      }),
    });
    capServer._runAiInstruction = async () => ({ ok: true, text: '[RUN_PC_TASK: Open Notepad and type ARIAL Live Test]' });
    const st = await capServer.start();
    const u = `http://127.0.0.1:${st.port}`;
    try {
      const info = capServer.createPairingSession();
      const claim = await fetch(`${u}/api/pair/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: info.pairingCode }),
      }).then((r) => r.json());
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${claim.deviceToken}` };

      const caps = await fetch(`${u}/api/capabilities`, { headers }).then((r) => r.json());
      assert.equal(caps.ok, true);
      assert.ok(caps.blockedModules.some((b) => b.id === 'shell-runner'));

      const buf = Buffer.from('arial binary payload');
      const up = await fetch(`${u}/api/files/upload`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'test.bin', dataBase64: buf.toString('base64'), sha256: sha256(buf) }),
      }).then((r) => r.json());
      assert.equal(up.ok, true);

      const badUp = await fetch(`${u}/api/files/upload`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'bad.bin', dataBase64: buf.toString('base64'), sha256: 'deadbeef' }),
      });
      assert.equal(badUp.status, 400);

      const exeUp = await fetch(`${u}/api/files/upload`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'payload.exe', dataBase64: buf.toString('base64'), sha256: sha256(buf) }),
      });
      assert.equal(exeUp.status, 400);

      const blocked = await fetch(`${u}/api/command`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'shell:exec', cmd: 'dir' }),
      });
      assert.equal(blocked.status, 403);

      const turn = await fetch(`${u}/api/command`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'voice:turn', text: 'Open Notepad on my PC and type ARIAL Live Test' }),
      }).then((r) => r.json());
      assert.equal(turn.ok, true);
      assert.equal(ranTask, 'Open Notepad and type ARIAL Live Test');
    } finally {
      capServer.stop();
    }
  });

  it('wakes desktop agent in new mode, streams deltas, and serves hologram assets safely', async () => {
    const sentToWindow = [];
    const wakeServer = new RemoteServer({
      userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'arial-wake-test-')),
      port: 0,
      getMainWindow: () => ({
        isDestroyed: () => false,
        webContents: {
          send: (ch, payload) => {
            sentToWindow.push({ ch, payload });
            if (ch === 'remote:session-event' && payload?.type === 'mobile:prompt') {
              setTimeout(async () => {
                wakeServer.deliverPcDelta({ text: 'Partial...', id: payload.requestId });
                await wakeServer.deliverPcResponse({ text: 'Complete from PC new agent.', id: payload.requestId });
              }, 20);
            }
          },
        },
      }),
    });
    const st = await wakeServer.start();
    const u = `http://127.0.0.1:${st.port}`;
    try {
      assert.equal(wakeServer.setVoiceMode({ mode: 'new', lane: 'beta' }), 'new');
      const info = wakeServer.createPairingSession();
      const claim = await fetch(`${u}/api/pair/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: info.pairingCode }),
      }).then((r) => r.json());
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${claim.deviceToken}` };

      const turn = await fetch(`${u}/api/command`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'voice:turn', text: 'Hello ARIAL' }),
      }).then((r) => r.json());
      assert.equal(turn.ok, true);
      assert.equal(turn.text, 'Complete from PC new agent.');
      const promptEvt = sentToWindow.find((e) => e.payload?.type === 'mobile:prompt');
      assert.equal(promptEvt.payload.wake, true);
      assert.equal(promptEvt.payload.mode, 'new');

      const holoOk = await fetch(`${u}/hologram/waves.mp4`);
      assert.equal(holoOk.status, 200);
      assert.equal(holoOk.headers.get('content-type'), 'video/mp4');
      const holoBad = await fetch(`${u}/hologram/secret.txt`);
      assert.equal(holoBad.status, 404);
    } finally {
      wakeServer.stop();
    }
  });
});
