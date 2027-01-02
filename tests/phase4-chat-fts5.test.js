'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createChatHistory, chatStartedAt, writeWhole } = require('../electron/services/chat-history');
const { createChatCarry } = require('../electron/services/chat-carry');
const { chunksOf, GAP_MS } = require('../electron/services/chat-index/chunks');
const { createChatTranscripts, isSpoken, linesOf } = require('../electron/services/chat-transcripts');
const { joinChunks } = require('../electron/services/chat-index/recall');
const { createChatIndex } = require('../electron/services/chat-index');
const { STAGED_FILES_DIR } = require('../electron/services/session-files');

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'arial-phase4-chat-'));
}

describe('Phase 4 Chat Transcripts, SQLite FTS5 Index, Recall & Clear', () => {
  it('filters non-spoken entries and splits chunks by 20-min gap and 800-char limit', () => {
    assert.equal(isSpoken({ role: 'user', text: '/compact' }), false);
    assert.equal(isSpoken({ role: 'user', text: '[RECOVERY] ping' }), false);
    assert.equal(isSpoken({ role: 'assistant', text: 'hidden', isHidden: true }), false);
    assert.equal(isSpoken({ role: 'user', text: 'Hello ARIAL, let us plan Lahore trip!' }), true);

    const t0 = new Date(2026, 3, 10, 10, 0).getTime();
    const t1 = t0 + 2 * 60000;
    const t2 = t1 + GAP_MS + 60000; // > 20-minute gap triggers new chunk
    const padTs = (ms) => {
      const d = new Date(ms);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    };

    const transcriptText = [
      'Chat log kept by the ARIAL app:',
      '',
      `[${padTs(t0)}] User: We should buy SQLite books today.`,
      `[${padTs(t1)}] Assistant: Noted, SQLite FTS5 is very fast.`,
      `[${padTs(t2)}] User: Also remind me about Islamabad meetings next Tuesday.`,
    ].join('\n');

    const chunks = chunksOf(transcriptText);
    assert.equal(chunks.length, 2);
    assert.ok(chunks[0].hash);
    assert.ok(chunks[0].at > 0);
    assert.match(chunks[0].text, /SQLite/);
    assert.match(chunks[1].text, /Islamabad/);

    // Long conversation (> 800 chars) within same time window also splits with overlap
    const longLines = [];
    for (let i = 0; i < 15; i += 1) {
      longLines.push(`[${padTs(t0 + i * 10000)}] User: Message number ${i} discussing distributed systems architecture and caching ${'x'.repeat(50)}.`);
    }
    const longChunks = chunksOf(longLines.join('\n'));
    assert.ok(longChunks.length >= 2);
    assert.ok(longChunks.every((c) => c.text.length <= 1200));

    // joinChunks deduplicates overlap lines cleanly
    const stitched = joinChunks([
      { text: '[2026-04-10 10:00] User: line 1\n[2026-04-10 10:01] Assistant: line 2' },
      { text: '[2026-04-10 10:01] Assistant: line 2\n[2026-04-10 10:02] User: line 3' },
    ]);
    assert.equal(stitched, '[2026-04-10 10:00] User: line 1\n[2026-04-10 10:01] Assistant: line 2\n[2026-04-10 10:02] User: line 3');
  });

  it('indexes transcripts in SQLite FTS5, supports Urdu/Hindi normalization & BM25 search + autoRecall', async () => {
    const dir = makeTmp();
    let chatIndex = null;
    try {
      const historyDir = path.join(dir, 'chat_store');
      const recordDir = path.join(dir, 'chat-transcripts');
      const dbPath = path.join(dir, 'chat-index.sqlite');
      const statePath = path.join(recordDir, 'state.json');

      const chatHistory = createChatHistory({ getDir: () => historyDir });
      const chatCarry = createChatCarry({ getDir: () => historyDir });
      chatIndex = createChatIndex({
        chatHistory,
        chatCarry,
        getDir: () => dir,
        getRecordDir: () => recordDir,
        getStatePath: () => statePath,
        getDbPath: () => dbPath,
        getUserDataDir: () => dir,
        getSessionsDir: () => path.join(dir, 'sessions'),
        getChatsPath: () => path.join(dir, 'chats.json'),
      });

      const oldTs = Date.now() - 2 * 24 * 60 * 60 * 1000;
      chatHistory.append('chat_alpha', [
        { role: 'user', text: 'My favorite database engine is PostgreSQL and SQLite FTS5.', ts: oldTs },
        { role: 'assistant', text: 'Got it, I will remember PostgreSQL and SQLite FTS5.', ts: oldTs + 30_000 },
        { role: 'user', text: 'مجھے کراچی جانا ہے کل شام کو', ts: oldTs + 60_000 },
      ]);

      await chatIndex.syncAll();
      const st = chatIndex.stats();
      assert.equal(st.ok, true);
      assert.equal(st.chats, 1);
      assert.ok(st.chunks >= 1);
      assert.ok(st.words >= 1);

      const res = await chatIndex.search({ query: 'PostgreSQL FTS5' });
      assert.equal(res.ok, true);
      assert.equal(res.via, 'words');
      assert.ok(res.hits.length >= 1);
      assert.ok(res.matches.length >= 1);
      assert.match(res.hits[0].snippet, /PostgreSQL/);

      // Roman/Urdu Unicode script search via normalizeForSearch fold + skeleton
      const urRes = await chatIndex.search({ query: 'کراچی' });
      assert.equal(urRes.ok, true);
      assert.ok(urRes.hits.length >= 1);
      assert.match(urRes.hits[0].snippet, /کراچی/);

      // autoRecall respects minWords and returns formatted [when] block
      const recall = await chatIndex.autoRecall({ text: 'Which database engine PostgreSQL did I mention?' });
      assert.equal(recall.ok, true);
      assert.equal(recall.off, false);
      assert.ok(recall.hits.length >= 1);
      assert.match(recall.note, /\[20\d\d-/);
      assert.match(recall.note, /PostgreSQL/);

      // Recent filter skips current active turns when recentChatId + recentMinutes set
      const nowRes = await chatIndex.search({
        query: 'PostgreSQL',
        recentChatId: 'chat_alpha',
        recentMinutes: 60 * 24 * 7,
      });
      assert.equal(nowRes.hits.length, 0);
    } finally {
      await chatIndex?.shutdown?.().catch(() => {});
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('supports quantized Int8 vector storage/searchMeaning and atomic chatClear with protected chats', async () => {
    const dir = makeTmp();
    let chatIndex = null;
    try {
      const historyDir = path.join(dir, 'chat_store');
      const recordDir = path.join(dir, 'chat-transcripts');
      const dbPath = path.join(dir, 'chat-index.sqlite');
      const statePath = path.join(recordDir, 'state.json');
      const sessionsDir = path.join(dir, 'sessions');
      const chatsPath = path.join(dir, 'chats.json');
      const stagedDir = path.join(dir, STAGED_FILES_DIR);

      const keepSessId = '11111111-1111-4111-8111-111111111111';
      const dropSessId = '22222222-2222-4222-8222-222222222222';
      fs.mkdirSync(sessionsDir, { recursive: true });
      fs.mkdirSync(stagedDir, { recursive: true });
      fs.writeFileSync(path.join(sessionsDir, `${keepSessId}.jsonl`), '{}\n');
      fs.writeFileSync(path.join(sessionsDir, `${dropSessId}.jsonl`), '{}\n');
      fs.writeFileSync(path.join(stagedDir, 'temp.txt'), 'staged');
      await writeWhole(chatsPath, JSON.stringify([
        { id: keepSessId, title: 'Keep Me' },
        { id: dropSessId, title: 'Drop Me' },
      ]));

      const chatHistory = createChatHistory({ getDir: () => historyDir });
      const chatCarry = createChatCarry({ getDir: () => historyDir });
      chatIndex = createChatIndex({
        chatHistory,
        chatCarry,
        getDir: () => dir,
        getRecordDir: () => recordDir,
        getStatePath: () => statePath,
        getDbPath: () => dbPath,
        getUserDataDir: () => dir,
        getSessionsDir: () => sessionsDir,
        getChatsPath: () => chatsPath,
      });

      const oldTs = Date.now() - 3 * 24 * 60 * 60 * 1000;
      chatHistory.append(keepSessId, [{ role: 'user', text: 'Keep my quantum physics notes safe.', ts: oldTs }]);
      chatHistory.append(dropSessId, [{ role: 'user', text: 'Drop this disposable coffee reminder.', ts: oldTs + 1000 }]);
      chatCarry.update(keepSessId, { summary: 'Physics notes', foldAt: 1, caughtUp: true });
      chatCarry.update(dropSessId, { summary: 'Coffee order', foldAt: 1, caughtUp: true });

      await chatIndex.syncAll();

      // Test Int8 vector quantize & searchMeaning via SQLite index directly
      const pending = chatIndex.ftsIndex.pending('test-embed-v1', { limit: 10, now: Date.now() + 700_000 });
      assert.equal(pending.length, 2);
      const saved = chatIndex.ftsIndex.setVectors([
        { id: pending[0].id, vec: [0.9, 0.1, 0.0, 0.0] },
        { id: pending[1].id, vec: [0.0, 0.1, 0.9, 0.0] },
      ], 'test-embed-v1');
      assert.equal(saved.ok, true);
      assert.equal(saved.saved, 2);

      const vs = chatIndex.ftsIndex.vectorStats('test-embed-v1');
      assert.equal(vs.done, 2);
      assert.equal(vs.left, 0);

      const sem = chatIndex.ftsIndex.searchMeaning([1.0, 0.0, 0.0, 0.0], 'test-embed-v1', { limit: 2 });
      assert.equal(sem.ok, true);
      assert.equal(sem.hits.length, 2);
      assert.ok(sem.hits[0].cos > sem.hits[1].cos);

      // Clear all except keepSessId
      const clr = await chatIndex.clearAll({ keepChats: [keepSessId] });
      assert.equal(clr.ok, true);
      assert.equal(chatHistory.read(dropSessId).total, 0);
      assert.equal(chatHistory.read(keepSessId).total, 1);
      assert.equal(fs.existsSync(path.join(sessionsDir, `${dropSessId}.jsonl`)), false);
      assert.equal(fs.existsSync(path.join(sessionsDir, `${keepSessId}.jsonl`)), true);
      assert.equal(chatIndex.stats().chats, 1);

      // Clear everything including keep
      const clrAll = await chatIndex.clearAll({});
      assert.equal(clrAll.ok, true);
      assert.equal(chatHistory.read(keepSessId).total, 0);
      assert.equal(fs.existsSync(path.join(sessionsDir, `${keepSessId}.jsonl`)), false);
      assert.deepEqual(fs.readdirSync(stagedDir), []);
      assert.equal(chatIndex.stats().chunks, 0);
      assert.equal(chatStartedAt([{ ts: 500 }, { ts: 200 }]), 200);
    } finally {
      await chatIndex?.shutdown?.().catch(() => {});
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
