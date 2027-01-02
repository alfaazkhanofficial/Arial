'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const { VoiceIdService } = require('../electron/services/voice-id');
const { voiceWorkerLaunch } = require('../electron/services/voice-id/worker');
const { VoiceBetaManager } = require('../electron/services/voice-beta-manager');
const { registerVoiceBetaHandlers } = require('../electron/main/ipc/voice-beta-handlers');
const { registerChatHandlers, ensureServices: ensureChatServices } = require('../electron/main/ipc/chat-handlers');

async function rmDirRetry(dirPath, attempts = 15) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
      return;
    } catch (err) {
      if (i === attempts - 1) return;
      await new Promise((r) => setTimeout(r, 120));
    }
  }
}

test('Phase 2B: VoiceIdService + Silero VAD Python worker lifecycle and store persistence', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-voice-id-'));
  const events = [];
  let changePushes = 0;

  const svc = new VoiceIdService({
    voicesRoot: path.join(tmpDir, 'Voices'),
    ownerProvider: () => 'local-test',
    launch: () => voiceWorkerLaunch({ userDataDir: tmpDir, baseEnv: process.env }),
    emit: (channel, payload) => events.push({ channel, payload }),
    onChange: async () => {
      changePushes += 1;
      return { live: true };
    },
    support: async () => true,
  });

  try {
    const initial = svc.status();
    assert.equal(initial.ok, true);
    assert.equal(initial.can, true);
    assert.deepEqual(initial.people, []);

    const supp = await svc.support();
    assert.deepEqual(supp, { ok: true, supported: true });

    const ready = await svc.prepare();
    assert.equal(ready.ok, true, `voice_worker ready failed: ${JSON.stringify(ready)}`);

    const beginRes = await svc.begin({ name: 'Alfaaz', relation: 'owner', canWork: true, canKnow: true, secs: 4 });
    assert.equal(beginRes.ok, true);
    assert.ok(beginRes.lesson);

    // Send 160ms of silent PCM16 frames @ 16kHz -> exercise real streaming path
    const pcm = Buffer.alloc(16000 * 0.16 * 2);
    const audioRes = svc.audio(beginRes.lesson, pcm, 16000);
    assert.equal(audioRes.ok, true);

    const cancelRes = svc.cancel(beginRes.lesson);
    assert.equal(cancelRes.ok, true);

    const vec = Array.from({ length: 256 }, (_, idx) => (idx === 0 ? 1 : 0));
    const saved = svc.learned({
      id: 'owner',
      name: 'Alfaaz',
      relation: 'Owner',
      can_work: true,
      can_know: true,
      templates: [vec],
    });
    assert.equal(saved.ok, true);

    const after = svc.status();
    assert.ok(after.owner);
    assert.equal(after.owner.name, 'Alfaaz');
    assert.equal(after.people.length, 0);

    // Save a guest too so people list and owner both work
    const guestRes = svc.learned({
      id: 'guest1',
      name: 'Guest One',
      relation: 'Friend',
      can_work: false,
      can_know: false,
      templates: [vec],
    });
    assert.equal(guestRes.ok, true);
    assert.equal(svc.status().people.length, 1);

    const eng = svc.forEngine('Alfaaz');
    assert.ok(eng);
    assert.equal(eng.on, true);
    assert.equal(eng.people.length, 2);

    await svc.set({ unknown: 'ignore' });
    assert.equal(svc.status().unknown, 'ignore');
    assert.ok(changePushes >= 1);

    await svc.forget('owner');
    assert.equal(svc.status().owner, null);
    assert.ok(events.some((e) => e.channel === 'voice-id:changed'));
  } finally {
    svc.close();
    await new Promise((r) => setTimeout(r, 250));
    await rmDirRetry(tmpDir);
  }
});

test('Phase 2C: VoiceBetaManager recall, compact, context, thinking, soulThink/Stop, and fileMemory wiring', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-vbm-2c-'));
  const sent = [];
  const calls = [];

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
      calls.push({ method: req.method, url: req.url, body });
      res.writeHead(200, { 'content-type': 'application/json' });
      if (req.url === '/beta/config') {
        res.end(JSON.stringify({ ok: true, config: { agent: { on: true } } }));
      } else if (req.url === '/beta/compact') {
        res.end(JSON.stringify({ ok: true, started: true }));
      } else if (req.url === '/beta/context') {
        res.end(JSON.stringify({ ok: true, context: { used: 1200, limit: 167000, window: 200000 } }));
      } else if (req.url === '/beta/thinking') {
        res.end(JSON.stringify({ ok: true, applied: true }));
      } else if (req.url === '/soul/think') {
        res.end(JSON.stringify({ ok: true, run: body.run }));
      } else if (req.url === '/soul/stop') {
        res.end(JSON.stringify({ ok: true, stopped: true }));
      } else {
        res.end(JSON.stringify({ ok: true }));
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    let recalledArgs = null;
    const mgr = new VoiceBetaManager({
      userDataDir: tmpDir,
      isAllowed: () => true,
      getAppGeminiKey: () => 'AIza-test-gemini',
      getAppOpenRouterKey: () => 'sk-or-test-key',
      recallNote: async (arg) => {
        recalledArgs = arg;
        if (arg.text.includes('turn off')) return { note: null, off: true };
        return { note: 'Previously discussed deploy steps.', off: false };
      },
    });
    mgr.setWindow({
      isDestroyed: () => false,
      webContents: { send: (channel, payload) => sent.push({ channel, payload }) },
    });
    mgr.saveConfig({ mode: 'custom', provider: 'anthropic', keys: { anthropic: 'sk-ant-test', gemini: 'AIza-test' } });
    const fakeMemDir = path.join(tmpDir, 'Memory', 'default');
    fs.mkdirSync(fakeMemDir, { recursive: true });
    mgr.setFileMemory({
      folder: () => fakeMemDir,
      agentSetup: async () => ({ ok: true, dir: fakeMemDir, rules: 'Keep memory concise.' }),
    });
    // Stub live engine child/port/token without spawning external process
    mgr.child = { pid: null };
    mgr.port = port;
    mgr.token = 'test-token';
    mgr.state = 'ready';
    mgr._ensureEngine = async () => {};

    const startRes = await mgr.start({
      chatId: 'chat-123',
      character: { id: 'custom', name: 'ARIAL', gender: 'female', prompt: 'Be helpful.' },
      agent: { user_name: 'Alfaaz', memory_dir: 'memory' },
    });
    assert.equal(startRes.ok, true);
    assert.equal(mgr._talkChatId, 'chat-123');
    const cfgCall = calls.find((c) => c.url === '/beta/config');
    assert.equal(cfgCall.body.recall, true);

    await mgr._onRecall({ id: 'rec-1', text: 'deploy steps from last week' });
    assert.equal(recalledArgs.chatId, 'chat-123');
    const recCall1 = calls.find((c) => c.url === '/beta/recall-result' && c.body.id === 'rec-1');
    assert.equal(recCall1.body.note, 'Previously discussed deploy steps.');
    assert.equal(recCall1.body.off, undefined);

    await mgr._onRecall({ id: 'rec-2', text: 'please turn off recall' });
    const recCall2 = calls.find((c) => c.url === '/beta/recall-result' && c.body.id === 'rec-2');
    assert.equal(recCall2.body.note, null);
    assert.equal(recCall2.body.off, true);

    // Invalid recall id must be ignored
    await mgr._onRecall({ id: '../bad', text: 'ignored' });
    assert.equal(calls.some((c) => c.url === '/beta/recall-result' && c.body.id === '../bad'), false);

    // Live thinking push from saveConfig and setThinking
    mgr.saveConfig({ thinking: 'high' });
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(calls.some((c) => c.url === '/beta/thinking' && c.body.level === 'high'));

    const thinkRes = await mgr.setThinking('medium');
    assert.equal(thinkRes.ok, true);
    const cmpRes = await mgr.compact();
    assert.equal(cmpRes.ok, true);
    assert.equal(cmpRes.started, true);
    const ctxRes = await mgr.contextUsage();
    assert.equal(ctxRes.ok, true);
    assert.equal(ctxRes.context.used, 1200);

    // Soul reflection lifecycle
    const badSoul = await mgr.soulThink({ run: 'run-1', mode: 'bad', system: 's', prompt: 'p' });
    assert.equal(badSoul.ok, false);
    assert.equal(badSoul.code, 'bad_request');

    const soulRes = await mgr.soulThink({
      run: 'soul-run-1',
      mode: 'moment',
      system: 'Reflect calmly.',
      prompt: 'Summarize the moment.',
      images: [],
    });
    assert.equal(soulRes.ok, true, `soulThink failed: ${JSON.stringify(soulRes)}`);
    assert.equal(soulRes.run, 'soul-run-1');

    mgr._onSoul({ event: 'soul', run: 'soul-run-1', kind: 'started', images: 0 });
    mgr._onSoul({ event: 'soul', run: 'soul-run-1', kind: 'step', tool: 'write', file: 'notes/a.md', action: 'created', n: 1 });
    mgr._onSoul({
      event: 'soul',
      run: 'soul-run-1',
      kind: 'done',
      status: 'done',
      mode: 'moment',
      text: 'Done reflecting.',
      writes: [{ file: 'notes/a.md', action: 'created' }],
      reads: 2,
      ms: 420,
      model: 'claude-haiku-5-5',
      cost_usd: 0.002,
    });
    const soulDone = sent.find((e) => e.channel === 'voice-beta:soul' && e.payload.kind === 'done');
    assert.ok(soulDone);
    assert.equal(soulDone.payload.status, 'done');
    assert.equal(soulDone.payload.writes[0].file, 'notes/a.md');
    assert.equal(soulDone.payload.costUsd, 0.002);

    const stopSoul = await mgr.soulStop({ run: 'soul-run-1' });
    assert.equal(stopSoul.ok, true);
    assert.equal(stopSoul.stopped, true);

    await mgr.leave();
    assert.equal(mgr._talkChatId, '');
    assert.equal(mgr._talkPeople, null);

    // Clear stub child cleanly without spawning taskkill
    mgr.child = null;
    mgr.stop();
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rmDirRetry(tmpDir);
  }
});

test('Phase 2C: voice-beta handlers and preload allowlist expose new Phase 2C channels', () => {
  const preloadSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'preload.js'), 'utf8');
  for (const ch of ['voice-beta:compact', 'voice-beta:context', 'voice-beta:set-thinking', 'voice-beta:soul-think', 'voice-beta:soul-stop']) {
    assert.ok(preloadSrc.includes(`'${ch}'`), `preload allowlist missing ${ch}`);
  }
  const handlersSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main', 'ipc', 'voice-beta-handlers.js'), 'utf8');
  for (const ch of ['voice-beta:compact', 'voice-beta:context', 'voice-beta:set-thinking']) {
    assert.ok(handlersSrc.includes(`'${ch}'`), `voice-beta-handlers missing ${ch}`);
  }
  assert.equal(typeof registerVoiceBetaHandlers, 'function');
  assert.equal(typeof registerChatHandlers, 'function');
  assert.equal(typeof ensureChatServices, 'function');
});
