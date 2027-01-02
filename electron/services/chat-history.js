'use strict';

const fs = require('fs');
const path = require('path');

const CHAT_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function isChatId(id) {
  return typeof id === 'string' && CHAT_ID_RE.test(id) && !id.includes('..');
}

function safeChatFileKey(id) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '_');
}

function createChatHistory({ getDir, logger = console } = {}) {
  if (typeof getDir !== 'function') {
    throw new Error('createChatHistory: getDir is required');
  }

  function ensureDirs() {
    const root = getDir();
    const chatsDir = path.join(root, 'chats');
    const archiveDir = path.join(root, 'archive');
    fs.mkdirSync(chatsDir, { recursive: true });
    fs.mkdirSync(archiveDir, { recursive: true });
    return { root, chatsDir, archiveDir };
  }

  function chatFile(chatId) {
    if (!isChatId(chatId)) throw new Error('invalid_chat_id');
    const { chatsDir } = ensureDirs();
    return path.join(chatsDir, `${safeChatFileKey(chatId)}.jsonl`);
  }

  function archiveFile(chatId) {
    if (!isChatId(chatId)) throw new Error('invalid_chat_id');
    const { archiveDir } = ensureDirs();
    return path.join(archiveDir, `${safeChatFileKey(chatId)}.jsonl`);
  }

  function normalizeEntry(entry = {}) {
    const role = typeof entry.role === 'string' ? entry.role : 'user';
    const text = String(entry.text ?? entry.content ?? '');
    const ts = Number.isFinite(Number(entry.ts)) ? Number(entry.ts) : Date.now();
    return {
      id: typeof entry.id === 'string' && entry.id ? entry.id : `msg_${ts}_${Math.random().toString(36).slice(2, 8)}`,
      role,
      text,
      ts,
      meta: entry.meta && typeof entry.meta === 'object' ? entry.meta : undefined,
    };
  }

  function append(chatId, entries) {
    const file = chatFile(chatId);
    const list = Array.isArray(entries) ? entries : [entries];
    const normalized = list.filter(Boolean).map(normalizeEntry);
    if (!normalized.length) return { ok: true, count: 0 };
    const lines = normalized.map((e) => JSON.stringify(e)).join('\n') + '\n';
    fs.appendFileSync(file, lines, 'utf8');
    return { ok: true, count: normalized.length, entries: normalized };
  }

  function appendArchive(chatId, entries) {
    const file = archiveFile(chatId);
    const list = Array.isArray(entries) ? entries : [entries];
    const normalized = list.filter(Boolean).map(normalizeEntry);
    if (!normalized.length) return { ok: true, count: 0 };
    const lines = normalized.map((e) => JSON.stringify(e)).join('\n') + '\n';
    fs.appendFileSync(file, lines, 'utf8');
    return { ok: true, count: normalized.length };
  }

  function readJsonl(file) {
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, 'utf8');
    const out = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        out.push(JSON.parse(trimmed));
      } catch (err) {
        logger.warn('[ChatHistory] skipping malformed line:', err?.message || err);
      }
    }
    return out;
  }

  function read(chatId, { limit = 500, offset = 0, before } = {}) {
    const file = chatFile(chatId);
    const all = readJsonl(file);
    const max = Math.max(1, Number(limit) || 500);
    let slice = all;
    if (before !== undefined && before !== null && before !== '') {
      const beforeNum = Number(before);
      const idx = Number.isFinite(beforeNum)
        ? all.findIndex((e) => Number(e.ts) >= beforeNum)
        : all.findIndex((e) => e.id === before);
      if (idx >= 0) slice = all.slice(0, idx);
    }
    const start = Math.max(0, Number(offset) || 0);
    const messages = slice.slice(Math.max(0, slice.length - max - start), slice.length - start);
    const more = slice.length > messages.length + start;
    return { ok: true, entries: messages, messages, more, total: all.length };
  }

  function listChatIds() {
    const { chatsDir } = ensureDirs();
    return fs
      .readdirSync(chatsDir)
      .filter((f) => f.endsWith('.jsonl'))
      .map((f) => f.slice(0, -6))
      .filter(isChatId);
  }

  function clear(chatId) {
    if (chatId) {
      const file = chatFile(chatId);
      if (fs.existsSync(file)) fs.unlinkSync(file);
      const arch = archiveFile(chatId);
      if (fs.existsSync(arch)) fs.unlinkSync(arch);
      return { ok: true, cleared: [chatId] };
    }
    const { chatsDir, archiveDir } = ensureDirs();
    const cleared = [];
    for (const dir of [chatsDir, archiveDir]) {
      for (const f of fs.readdirSync(dir)) {
        if (f.endsWith('.jsonl')) {
          fs.unlinkSync(path.join(dir, f));
          cleared.push(f.slice(0, -6));
        }
      }
    }
    return { ok: true, cleared };
  }

  function importLegacy(chatsArray) {
    if (!Array.isArray(chatsArray)) return { ok: false, error: 'bad_request' };
    let importedChats = 0;
    let importedMessages = 0;
    for (const conv of chatsArray) {
      const id = String(conv?.id || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 128);
      if (!isChatId(id)) continue;
      const msgs = Array.isArray(conv.messages) ? conv.messages : [];
      if (!msgs.length) continue;
      const existing = readJsonl(chatFile(id));
      const seen = new Set(existing.map((m) => m.id));
      const fresh = msgs.map(normalizeEntry).filter((m) => !seen.has(m.id));
      if (fresh.length) {
        append(id, fresh);
        importedMessages += fresh.length;
      }
      importedChats += 1;
    }
    return { ok: true, importedChats, importedMessages };
  }

  return {
    isChatId,
    append,
    appendArchive,
    read,
    readAll: (chatId) => readJsonl(chatFile(chatId)),
    listChatIds,
    clear,
    importLegacy,
  };
}

const _chatHistoryFs = require('fs');
const _chatHistoryPath = require('path');

function chatStartedAt(entries) {
  if (!Array.isArray(entries)) return 0;
  let earliest = Infinity;
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const raw = e.ts ?? e.timestamp ?? e.sessionStart?.at;
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0 && n < earliest) {
      earliest = n;
    }
  }
  return Number.isFinite(earliest) ? earliest : 0;
}

function isRetryableRenameError(err) {
  const code = err?.code;
  return code === 'EPERM' || code === 'EACCES' || code === 'EBUSY';
}

async function writeWhole(file, text) {
  await _chatHistoryFs.promises.mkdir(_chatHistoryPath.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  const handle = await _chatHistoryFs.promises.open(tmp, 'w');
  try {
    await handle.writeFile(String(text ?? ''), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  let lastErr = null;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      await _chatHistoryFs.promises.rename(tmp, file);
      return;
    } catch (err) {
      lastErr = err;
      if (!isRetryableRenameError(err) || attempt === 4) break;
      await new Promise((r) => setTimeout(r, 40 * attempt));
    }
  }
  try { await _chatHistoryFs.promises.rm(tmp, { force: true }); } catch {}
  throw lastErr;
}

async function appendFileSynced(file, text) {
  await _chatHistoryFs.promises.mkdir(_chatHistoryPath.dirname(file), { recursive: true });
  const handle = await _chatHistoryFs.promises.open(file, 'a');
  try {
    await handle.writeFile(String(text ?? ''), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
}

const _baseCreateChatHistory = createChatHistory;

function createChatHistoryWithTranscripts(opts = {}) {
  const base = _baseCreateChatHistory(opts);
  const listeners = new Set();
  if (typeof opts.onChange === 'function') listeners.add(opts.onChange);

  const emitChange = (chatId, meta) => {
    for (const fn of listeners) {
      try { fn(chatId, meta); } catch {}
    }
  };

  function addChangeListener(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function append(chatId, entries) {
    const res = base.append(chatId, entries);
    if (res?.ok !== false && isChatId(chatId)) emitChange(chatId, { type: 'append' });
    return res;
  }

  function appendArchive(chatId, entries) {
    const res = base.appendArchive(chatId, entries);
    if (res?.ok !== false && isChatId(chatId)) emitChange(chatId, { type: 'archive' });
    return res;
  }

  function clear(chatId, clearOpts = {}) {
    const keepList = Array.isArray(clearOpts?.keepChats) ? clearOpts.keepChats.filter(isChatId) : [];
    if (!chatId && keepList.length > 0) {
      const keep = new Set(keepList);
      let removedChats = 0;
      for (const id of base.listChatIds()) {
        if (keep.has(id)) continue;
        const r = base.clear(id);
        if (r?.ok !== false) removedChats += 1;
      }
      emitChange(null, { type: 'clear', cleared: true, keepChats: keepList });
      return { ok: true, removedChats, legacy: false };
    }
    const res = base.clear(chatId);
    if (res?.ok !== false) emitChange(chatId || null, { type: 'clear', cleared: true });
    return res;
  }

  function importLegacy(chats) {
    const res = base.importLegacy(chats);
    if (res?.ok !== false) emitChange(null, { type: 'import-legacy' });
    return res;
  }

  async function forEachOwnHistory(fn) {
    if (typeof fn !== 'function') return;
    for (const id of base.listChatIds()) {
      await fn(id, base.readAll(id));
    }
  }

  async function forEachHistory(fn) {
    await forEachOwnHistory(fn);
  }

  return {
    ...base,
    getDir: () => opts.getDir(),
    onChange: addChangeListener,
    append,
    appendHistory: append,
    appendArchive,
    readHistory: (chatId, readOpts) => base.read(chatId, readOpts),
    clear,
    clearHistory: clear,
    importLegacy,
    forEachOwnHistory,
    forEachHistory,
  };
}

module.exports = {
  createChatHistory: createChatHistoryWithTranscripts,
  isChatId,
  chatStartedAt,
  writeWhole,
  appendFileSynced,
};
