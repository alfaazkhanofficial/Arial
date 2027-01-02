'use strict';

// ═══════════════════════════════════════════════════════════════
//  Chat Transcripts — clean monthly plain-text logs per chat
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { isChatId, chatStartedAt, writeWhole } = require('./chat-history');

const FORMAT = 2;
const PIECE_CHARS = 200;
const LINE_LIMIT = 400;
const MAX_KEPT_CLEARED = 100;
const MAX_PARAGRAPH_CHARS = 160;

const HEADER = 'Chat log kept by the ARIAL app: what the user ("User") and the AI character ("Assistant") said to each other, in voice and in typed chat. One message per line, oldest first; a long message continues on the following lines. Times are this PC\'s local time.\n\n';
const ARCHIVE_HEADER = 'Chat log kept by the ARIAL app: earlier conversations between the user ("User") and the AI character ("Assistant"). One message per line, oldest first; a long message continues on the following lines; a "--- Conversation started … ---" line opens each conversation. Times are this PC\'s local time.\n';

const SYSTEM_PREFIXES = ['[RECOVERY]', '[DELEGATION_COMPLETE]', '[SYSTEM_DATA_LOAD]', '[SYSTEM_INIT_FETCH]', '[Attached '];
const SLASH_CMD_RE = /^\/(context|compact|clear)$/;
const CURRENT_FILE_RE = /^(\d{4}-\d{2}|undated)\.txt$/;
const EARLIER_FILE_RE = /^earlier-(\d{4}-\d{2}|undated)\.txt$/;

const pad2 = (n) => String(n).padStart(2, '0');

function toValidDate(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? null : d;
}

function stamp(ts) {
  const d = toValidDate(ts);
  if (!d) return 'unknown time';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function monthOf(ts) {
  const d = toValidDate(ts);
  if (!d) return 'undated';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function isSpoken(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.role !== 'user' && entry.role !== 'assistant') return false;
  if (entry.isHidden || entry.betaQuiet || entry.betaVoice) return false;
  const q = typeof entry.text === 'string' ? entry.text.trim() : '';
  if (!q || SYSTEM_PREFIXES.some((p) => q.startsWith(p))) return false;
  if (entry.role === 'user' && SLASH_CMD_RE.test(q)) return false;
  return true;
}

function piecesOf(raw, maxLen = PIECE_CHARS) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const pieces = [];
  let cur = '';
  for (let sent of clean.split(/(?<=[.?!۔؟।])\s+/)) {
    while (sent.length > maxLen) {
      let cut = sent.lastIndexOf(' ', maxLen);
      if (cut < maxLen / 2) cut = maxLen;
      if (cur) { pieces.push(cur); cur = ''; }
      pieces.push(sent.slice(0, cut).trim());
      sent = sent.slice(cut).trim();
    }
    if (!sent) continue;
    if (cur && cur.length + 1 + sent.length > maxLen) {
      pieces.push(cur);
      cur = sent;
    } else {
      cur = cur ? `${cur} ${sent}` : sent;
    }
  }
  if (cur) pieces.push(cur);
  return pieces;
}

function linesOf(entry) {
  const clean = String(entry.text || '').replace(/\s+/g, ' ').trim();
  let pieces = piecesOf(clean);
  if (pieces.length > LINE_LIMIT) {
    const head = pieces.slice(0, LINE_LIMIT);
    const keptChars = head.reduce((acc, s) => acc + s.length, 0);
    const rest = Math.max(1, clean.length - keptChars);
    head.push(`[… ${rest} more characters of this message are not kept in this log]`);
    pieces = head;
  }
  if (Array.isArray(entry.attachments) && entry.attachments.length) {
    const names = entry.attachments
      .map((a) => String(a?.name || a?.fileName || a?.path || '').trim())
      .filter(Boolean)
      .map((n) => (n.length > MAX_PARAGRAPH_CHARS ? `${n.slice(0, MAX_PARAGRAPH_CHARS)} …` : n));
    if (names.length) {
      pieces.push(`[attached: ${names.join(', ')}]`);
    }
  }
  if (!pieces.length) return [];
  const ts = entry.timestamp ?? entry.ts;
  const who = entry.role === 'user' ? 'User' : 'Assistant';
  const out = [`[${stamp(ts)}] ${who}: ${pieces[0]}`];
  for (let i = 1; i < pieces.length; i += 1) {
    out.push(pieces[i]);
  }
  return out;
}

function createChatTranscripts({
  getDir,
  getStatePath,
  forEachOwnHistory,
  onChange,
  quietMs = 5000,
  maxWaitMs = 60000,
  logger = console,
} = {}) {
  if (typeof getDir !== 'function') throw new Error('createChatTranscripts: getDir is required');
  if (typeof getStatePath !== 'function') throw new Error('createChatTranscripts: getStatePath is required');
  if (typeof forEachOwnHistory !== 'function') throw new Error('createChatTranscripts: forEachOwnHistory is required');

  let chain = Promise.resolve();
  let timer = null;
  let deadline = 0;
  const pending = new Set();

  const serialize = (fn) => {
    const next = chain.then(fn, fn);
    chain = next.then(() => undefined, () => undefined);
    return next;
  };

  function chatDir(chatId) {
    return path.join(getDir(), String(chatId));
  }

  function notify(chatId, rebuilt) {
    if (typeof onChange !== 'function') return;
    try { onChange({ chatId, rebuilt: Boolean(rebuilt) }); } catch (err) {
      logger.warn('[ChatTranscripts] copy ki khabar na di ja saki:', err?.message || err);
    }
  }

  async function readState() {
    let raw = null;
    try {
      raw = JSON.parse(await fs.promises.readFile(getStatePath(), 'utf8'));
    } catch { raw = null; }
    const obj = raw && typeof raw === 'object';
    return {
      version: 1,
      format: obj && Number.isFinite(Number(raw.format)) ? Math.max(1, Math.floor(Number(raw.format))) : FORMAT,
      chats: obj && raw.chats && typeof raw.chats === 'object' && !Array.isArray(raw.chats) ? raw.chats : {},
      legacy: obj && raw.legacy && typeof raw.legacy === 'object' ? raw.legacy : null,
      cleared: obj && Array.isArray(raw.cleared) ? raw.cleared.filter((x) => typeof x === 'string') : [],
    };
  }

  async function saveState(state) {
    await writeWhole(getStatePath(), `${JSON.stringify(state)}\n`);
  }

  async function listTranscriptFiles(chatId, regex) {
    try {
      const names = await fs.promises.readdir(chatDir(chatId));
      return names.filter((n) => regex.test(n));
    } catch (err) {
      if (err && err.code === 'ENOENT') return [];
      throw err;
    }
  }

  async function removeMatching(chatId, regex) {
    const files = await listTranscriptFiles(chatId, regex);
    for (const f of files) {
      await fs.promises.rm(path.join(chatDir(chatId), f), { force: true });
    }
  }

  async function rebuildChat(chatId, state) {
    const dir = chatDir(chatId);
    let wrote = 0;
    const months = new Map();
    let entries = [];
    await forEachOwnHistory((id, list) => {
      if (id === chatId && Array.isArray(list)) entries = list;
    });
    for (const e of entries) {
      if (!isSpoken(e)) continue;
      const lines = linesOf(e);
      if (!lines.length) continue;
      const m = monthOf(e.timestamp ?? e.ts);
      if (!months.has(m)) months.set(m, []);
      months.get(m).push(...lines);
    }
    await removeMatching(chatId, CURRENT_FILE_RE);
    for (const [m, lines] of months) {
      const file = path.join(dir, `${m}.txt`);
      await writeWhole(file, `${HEADER}${lines.join('\n')}\n`);
      wrote += 1;
    }
    const last = entries.filter(isSpoken).pop();
    state.chats[chatId] = {
      lastId: last?.id || '',
      lastTs: Number(last?.timestamp ?? last?.ts ?? 0) || 0,
      format: FORMAT,
    };
    return wrote;
  }

  function armFlush(delayMs) {
    if (timer) { clearTimeout(timer); timer = null; }
    const now = Date.now();
    if (!deadline) deadline = now + maxWaitMs;
    const wait = Math.max(0, Math.min(delayMs, Math.max(0, deadline - now)));
    timer = setTimeout(() => { timer = null; void flush(); }, wait);
    timer.unref?.();
  }

  function schedule(chatId) {
    if (!isChatId(chatId)) return;
    pending.add(chatId);
    armFlush(quietMs);
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    deadline = 0;
    const ids = [...pending];
    pending.clear();
    if (!ids.length) return chain;
    return serialize(async () => {
      const state = await readState();
      for (const chatId of ids) {
        try {
          await rebuildChat(chatId, state);
          notify(chatId, true);
        } catch (err) {
          logger.warn('[ChatTranscripts] chat ki copy likhi na ja saki:', err?.message || err);
        }
      }
      await saveState(state);
    });
  }

  function sync() {
    return serialize(async () => {
      const state = await readState();
      let rebuilt = 0;
      await forEachOwnHistory(async (chatId) => {
        if (!isChatId(chatId)) return;
        const cur = state.chats[chatId];
        if (!cur || cur.format !== FORMAT) {
          await rebuildChat(chatId, state);
          notify(chatId, true);
          rebuilt += 1;
        }
      });
      if (rebuilt > 0) await saveState(state);
      return { ok: true, rebuilt };
    });
  }

  function writeLegacy(archiveBatches = []) {
    return serialize(async () => {
      const state = await readState();
      const byChat = new Map();
      for (const batch of Array.isArray(archiveBatches) ? archiveBatches : []) {
        const chatId = String(batch?.chatId || '');
        if (!isChatId(chatId)) continue;
        const started = chatStartedAt(batch.entries || []);
        const month = monthOf(started);
        const lines = [];
        for (const e of batch.entries || []) {
          if (isSpoken(e)) lines.push(...linesOf(e));
        }
        if (!lines.length) continue;
        const key = `${chatId}\0${month}`;
        if (!byChat.has(key)) byChat.set(key, { chatId, month, blocks: [] });
        byChat.get(key).blocks.push(`\n--- Conversation started ${stamp(started)} ---\n${lines.join('\n')}\n`);
      }
      let wrote = 0;
      for (const { chatId, month, blocks } of byChat.values()) {
        try {
          const file = path.join(chatDir(chatId), `earlier-${month}.txt`);
          await fs.promises.mkdir(chatDir(chatId), { recursive: true });
          const exists = fs.existsSync(file);
          const prefix = exists ? '' : ARCHIVE_HEADER;
          await fs.promises.appendFile(file, prefix + blocks.join(''), 'utf8');
          wrote += 1;
          notify(chatId, true);
        } catch (err) {
          logger.warn('[ChatTranscripts] purani chats ki copy likhi na ja saki:', err?.message || err);
        }
      }
      if (wrote > 0) await saveState(state);
      return { ok: true, wrote };
    });
  }

  function legacyDone() {
    return serialize(async () => {
      const state = await readState();
      state.legacy = { done: true, at: Date.now() };
      await saveState(state);
      return { ok: true };
    });
  }

  function clear(chatId, { keepChats = [], legacyGone = false } = {}) {
    return serialize(async () => {
      const keep = new Set(Array.isArray(keepChats) ? keepChats.filter(isChatId) : []);
      const state = await readState();
      if (chatId) {
        pending.delete(chatId);
        await fs.promises.rm(chatDir(chatId), { recursive: true, force: true }).catch((err) => {
          logger.warn('[ChatTranscripts] chat ki copy mit na saki:', err?.message || err);
        });
        delete state.chats[chatId];
        state.cleared = [...state.cleared.filter((x) => x !== chatId), chatId].slice(-MAX_KEPT_CLEARED);
      } else {
        pending.clear();
        let dirs = [];
        try { dirs = await fs.promises.readdir(getDir()); } catch { dirs = []; }
        for (const id of dirs) {
          if (!isChatId(id) || keep.has(id)) continue;
          await fs.promises.rm(chatDir(id), { recursive: true, force: true }).catch((err) => {
            logger.warn('[ChatTranscripts] chat ki copy mit na saki:', err?.message || err);
          });
          delete state.chats[id];
        }
        if (legacyGone) state.legacy = null;
      }
      await saveState(state);
      return { ok: true };
    });
  }

  return { schedule, flush, sync, writeLegacy, legacyDone, clear };
}

module.exports = {
  createChatTranscripts,
  isSpoken,
  linesOf,
  piecesOf,
  stamp,
  monthOf,
  FORMAT,
  PIECE_CHARS,
};
