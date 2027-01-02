'use strict';

// ═══════════════════════════════════════════════════════════════
//  Chat Index — Orchestrates transcripts, SQLite FTS5, and recall
// ═══════════════════════════════════════════════════════════════

const path = require('path');
const { createChatTranscripts } = require('./chat-transcripts');
const { createChatIndex: createFtsIndex } = require('./chat-index/index');
const { createRecall } = require('./chat-index/recall');
const { createChatClear } = require('./chat-clear');

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function createChatIndex({
  chatHistory,
  chatCarry,
  getDir,
  getDbPath,
  getRecordDir,
  getStatePath,
  getUserDataDir,
  getSessionsDir,
  getChatsPath,
  embedFn = null,
  policy,
  chatName,
  quietMs = 150,
  maxWaitMs = 2000,
  logger = console,
} = {}) {
  if (!chatHistory) {
    throw new Error('createChatIndex: chatHistory is required');
  }

  const baseDir = () => {
    if (typeof getDir === 'function') return getDir();
    if (typeof chatHistory.getDir === 'function') return chatHistory.getDir();
    return '';
  };

  const resolveRecordDir = typeof getRecordDir === 'function'
    ? getRecordDir
    : () => path.join(baseDir(), '_transcripts');

  const resolveStatePath = typeof getStatePath === 'function'
    ? getStatePath
    : () => path.join(resolveRecordDir(), 'state.json');

  const resolveDbPath = typeof getDbPath === 'function'
    ? getDbPath
    : () => path.join(baseDir(), '_index', 'chat-index.sqlite');

  let ftsIndex = null;
  let transcripts = null;
  let recall = null;
  let chatClear = null;
  let didInitialSync = false;

  ftsIndex = createFtsIndex({
    getDbPath: resolveDbPath,
    getRecordDir: resolveRecordDir,
    onSynced: () => {
      try { recall?.scheduleBackfill?.(); } catch {}
    },
    logger,
  });

  transcripts = createChatTranscripts({
    getDir: resolveRecordDir,
    getStatePath: resolveStatePath,
    forEachOwnHistory: (fn) => chatHistory.forEachOwnHistory(fn),
    onChange: ({ chatId }) => {
      if (chatId) ftsIndex.schedule(chatId);
    },
    quietMs,
    maxWaitMs,
    logger,
  });

  recall = createRecall({
    index: ftsIndex,
    embedFn,
    policy,
    chatName,
    logger,
  });

  chatClear = createChatClear({
    chatHistory,
    chatTranscripts: transcripts,
    chatCarry,
    chatIndex: ftsIndex,
    getUserDataDir: getUserDataDir || baseDir,
    getSessionsDir,
    getChatsPath,
    logger,
  });

  if (typeof chatHistory.onChange === 'function') {
    chatHistory.onChange((chatId, meta) => {
      if (meta?.cleared) return;
      if (chatId) {
        transcripts.schedule(chatId);
      } else {
        void syncAll();
      }
    });
  }

  function schedule(chatId) {
    transcripts.schedule(chatId);
  }

  async function flush() {
    await transcripts.flush();
    await ftsIndex.flush();
  }

  async function syncChat(chatId) {
    transcripts.schedule(chatId);
    await transcripts.flush();
    return ftsIndex.syncChat(chatId);
  }

  async function syncAll() {
    await transcripts.flush();
    await transcripts.sync();
    const res = await ftsIndex.syncAll();
    didInitialSync = true;
    return res;
  }

  async function ensureFreshForQuery() {
    await transcripts.flush();
    await ftsIndex.flush();
    if (!didInitialSync) {
      await syncAll();
    }
  }

  function normalizeHit(hit) {
    const snippet = hit.snippet || hit.text || '';
    return {
      ...hit,
      role: hit.role || 'transcript',
      text: snippet,
      snippet,
    };
  }

  async function search(arg1 = {}, arg2 = {}) {
    const opts = typeof arg1 === 'string'
      ? { query: arg1, ...(arg2 || {}) }
      : (arg1 || {});
    const q = String(opts.query || '').trim();
    if (!q) return { ok: true, via: 'empty', hits: [], matches: [] };
    await ensureFreshForQuery();
    const res = await recall.search(q, {
      chatId: opts.chatId,
      limit: opts.limit,
      recentChatId: opts.recentChatId,
      recentMinutes: opts.recentMinutes,
    });
    const hits = (res.hits || []).map(normalizeHit);
    return {
      ok: res.ok !== false,
      ...(res.code ? { code: res.code } : {}),
      via: res.via || 'words',
      hits,
      matches: hits,
    };
  }

  async function autoRecall(arg1 = {}, arg2 = {}) {
    const opts = typeof arg1 === 'string'
      ? { prompt: arg1, ...(arg2 || {}) }
      : (arg1 || {});
    const q = String(opts.prompt ?? opts.text ?? opts.query ?? '').trim();
    if (!q) return { ok: true, off: false, hits: [], recalled: [], blocks: [], note: '', text: '' };
    await ensureFreshForQuery();
    const res = await recall.autoRecall(q, {
      chatId: opts.chatId,
      exclude: opts.exclude,
      minAgeMinutes: opts.minAgeMinutes,
      timeoutMs: opts.timeoutMs,
    });
    const hits = (res.hits || []).map(normalizeHit);
    const note = res.note || '';
    return {
      ok: true,
      off: Boolean(res.off),
      via: res.via || 'words',
      hits,
      recalled: hits,
      blocks: res.blocks || [],
      note,
      text: note,
    };
  }

  async function removeChat(chatId) {
    await ftsIndex.removeChat(chatId);
    await transcripts.clear(chatId);
    return { ok: true };
  }

  async function scrub(keepChats = []) {
    await ftsIndex.scrub(keepChats);
    await transcripts.clear(null, { keepChats });
    return { ok: true };
  }

  async function shutdown() {
    recall.shutdown();
    await flush();
    await ftsIndex.shutdown();
  }

  return {
    schedule,
    flush,
    syncChat,
    syncAll,
    search,
    autoRecall,
    stats: () => ftsIndex.stats(),
    around: (id, opts) => ftsIndex.around(id, opts),
    removeChat,
    scrub,
    clear: (chatIdOrOpts, maybeOpts) => chatClear.clear(chatIdOrOpts, maybeOpts),
    clearAll: (opts) => chatClear.clearAll(opts),
    getPolicy: () => recall.getPolicy(),
    setPolicy: (next) => recall.setPolicy(next),
    shutdown,
    transcripts,
    ftsIndex,
    recall,
    chatClear,
  };
}

module.exports = { createChatIndex, tokenize };
