'use strict';

// ═══════════════════════════════════════════════════════════════
//  Chat Index — SQLite + FTS5 + optional Int8 vector store
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { chunksOf } = require('./chunks');
const { normalizeForSearch, queryTokens, contentHash } = require('../memory/normalize');
const { isChatId } = require('../chat-history');

function openSqliteDatabase(dbPath) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    return new BetterSqlite3(dbPath);
  } catch (err) {
    // Allow CLI Node 22 tests to run without rebuilding Electron's native ABI 132 module.
    const msg = String(err?.message || '');
    const isAbiMismatch = err?.code === 'ERR_DLOPEN_FAILED' || msg.includes('NODE_MODULE_VERSION');
    if (!isAbiMismatch) throw err;
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(dbPath);
    return {
      exec: (sql) => raw.exec(sql),
      close: () => raw.close(),
      prepare: (sql) => raw.prepare(sql),
      pragma: (str, opts) => {
        if (opts && opts.simple) {
          const row = raw.prepare(`PRAGMA ${str}`).get();
          if (!row || typeof row !== 'object') return undefined;
          const keys = Object.keys(row);
          return keys.length ? row[keys[0]] : undefined;
        }
        raw.exec(`PRAGMA ${str}`);
        return undefined;
      },
      transaction: (fn) => (...args) => {
        raw.exec('BEGIN IMMEDIATE');
        try {
          const res = fn(...args);
          raw.exec('COMMIT');
          return res;
        } catch (txErr) {
          try { raw.exec('ROLLBACK'); } catch {}
          throw txErr;
        }
      },
    };
  }
}

const SCHEMA_VERSION = 2;
const SETTLE_MS = 600000;
const TRANSCRIPT_FILE_RE = /^(earlier-)?(\d{4}-\d{2}|undated)\.txt$/;
const DEFAULT_WORD_BONUS = 0.03;

function quantizeInt8(vec) {
  if (!vec || !vec.length) return null;
  let maxAbs = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const a = Math.abs(Number(vec[i]) || 0);
    if (a > maxAbs) maxAbs = a;
  }
  const out = new Int8Array(vec.length);
  if (maxAbs === 0) return Buffer.from(out.buffer);
  const scale = 127 / maxAbs;
  for (let i = 0; i < vec.length; i += 1) {
    const q = Math.round((Number(vec[i]) || 0) * scale);
    out[i] = Math.max(-127, Math.min(127, q));
  }
  return Buffer.from(out.buffer);
}

function asInt8View(buf, expectedDim) {
  if (!buf || typeof buf.length !== 'number') return null;
  if (expectedDim && buf.length !== expectedDim) return null;
  if (buf instanceof Int8Array) return buf;
  return new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function ftsQuoteToken(token) {
  const cleaned = String(token || '').replace(/"/g, '').trim();
  if (!cleaned) return '';
  return `"${cleaned}"`;
}

function buildFtsMatchQuery(tokens) {
  const parts = [];
  const seen = new Set();
  for (const tok of tokens) {
    const subParts = [];
    const fold = ftsQuoteToken(tok.fold);
    const skel = ftsQuoteToken(tok.skel);
    if (fold) subParts.push(`fold : ${fold}`);
    if (skel && skel !== fold) subParts.push(`skel : ${skel}`);
    if (!subParts.length) continue;
    const expr = subParts.length > 1 ? `(${subParts.join(' OR ')})` : subParts[0];
    if (!seen.has(expr)) {
      seen.add(expr);
      parts.push(expr);
    }
  }
  return parts.join(' OR ');
}

function computeWordCoverage(tokens, foldText, skelText) {
  if (!tokens.length) return 0;
  const fSet = new Set(String(foldText || '').split(/\s+/).filter(Boolean));
  const sSet = new Set(String(skelText || '').split(/\s+/).filter(Boolean));
  let matched = 0;
  for (const tok of tokens) {
    const f = tok.fold;
    const s = tok.skel;
    let ok = (f && fSet.has(f)) || (s && sSet.has(s));
    if (!ok && f && f.length >= 3) {
      for (const word of fSet) {
        if (word.startsWith(f)) { ok = true; break; }
      }
    }
    if (!ok && s && s.length >= 3) {
      for (const word of sSet) {
        if (word.startsWith(s)) { ok = true; break; }
      }
    }
    if (ok) matched += 1;
  }
  return matched / tokens.length;
}

function mapChunkRow(row, extra = {}) {
  return {
    id: row.id,
    chatId: row.chat_id,
    file: row.file,
    seq: row.seq,
    at: row.at,
    stamp: row.stamp,
    text: row.text,
    ...extra,
  };
}

function isCorruptError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'SQLITE_CORRUPT'
    || code === 'SQLITE_NOTADB'
    || msg.includes('database disk image is malformed')
    || msg.includes('file is not a database');
}

function createChatIndex({
  getDbPath,
  getRecordDir,
  onSynced,
  settleMs = SETTLE_MS,
  logger = console,
} = {}) {
  if (typeof getDbPath !== 'function') throw new Error('createChatIndex: getDbPath is required');
  if (typeof getRecordDir !== 'function') throw new Error('createChatIndex: getRecordDir is required');

  let db = null;
  let broken = false;
  let recoveredOnce = false;
  const stmts = new Map();
  let memCache = null;

  let syncChain = Promise.resolve();
  const pendingChats = new Set();
  let debounceTimer = null;

  const serialize = (fn) => {
    const next = syncChain.then(fn, fn);
    syncChain = next.then(() => undefined, () => undefined);
    return next;
  };

  function closeDb() {
    stmts.clear();
    memCache = null;
    if (db) {
      try { db.close(); } catch {}
      db = null;
    }
  }

  function unlinkDbFiles(dbPath) {
    for (const suffix of ['', '-wal', '-shm']) {
      try { fs.rmSync(`${dbPath}${suffix}`, { force: true }); } catch {}
    }
  }

  function createSchema(database) {
    database.exec(`
      DROP TABLE IF EXISTS chunks_fts;
      DROP TABLE IF EXISTS chunks;
      DROP TABLE IF EXISTS files;

      CREATE TABLE chunks (
        id INTEGER PRIMARY KEY,
        chat_id TEXT NOT NULL,
        file TEXT NOT NULL,
        seq INTEGER NOT NULL,
        at INTEGER NOT NULL,
        stamp TEXT NOT NULL,
        text TEXT NOT NULL,
        hash TEXT NOT NULL,
        model TEXT,
        vec BLOB
      );
      CREATE UNIQUE INDEX chunks_place ON chunks(chat_id, file, seq);
      CREATE INDEX chunks_hash ON chunks(hash);

      CREATE VIRTUAL TABLE chunks_fts USING fts5(fold, skel, tokenize='unicode61');
      INSERT INTO chunks_fts(chunks_fts, rank) VALUES ('secure-delete', 1);

      CREATE TABLE files (
        chat_id TEXT NOT NULL,
        file TEXT NOT NULL,
        size INTEGER NOT NULL,
        mtime INTEGER NOT NULL,
        PRIMARY KEY (chat_id, file)
      );

      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
  }

  function ensureOpen() {
    if (db) return true;
    if (broken) return false;
    const dbPath = getDbPath();
    try {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      db = openSqliteDatabase(dbPath);
      db.pragma('journal_mode = WAL');
      db.pragma('synchronous = NORMAL');
      db.pragma('secure_delete = ON');
      const version = db.pragma('user_version', { simple: true });
      const hasChunks = db.prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'chunks'"
      ).get();
      const hasFts = db.prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'chunks_fts'"
      ).get();
      if (!hasChunks || !hasFts || Number(version) !== SCHEMA_VERSION) {
        createSchema(db);
      }
      return true;
    } catch (err) {
      logger.warn('[ChatIndex] SQLite kholna nakam:', err?.message || err);
      closeDb();
      if (!recoveredOnce && isCorruptError(err)) {
        recoveredOnce = true;
        unlinkDbFiles(dbPath);
        return ensureOpen();
      }
      broken = true;
      return false;
    }
  }

  function handleIoError(err, label) {
    logger.warn(label, err?.message || err);
    if (isCorruptError(err)) {
      const dbPath = getDbPath();
      closeDb();
      if (!recoveredOnce) {
        recoveredOnce = true;
        unlinkDbFiles(dbPath);
        ensureOpen();
      }
    }
  }

  function stmt(sql) {
    let cached = stmts.get(sql);
    if (!cached) {
      cached = db.prepare(sql);
      stmts.set(sql, cached);
    }
    return cached;
  }

  function isReady() {
    return ensureOpen();
  }

  function notifySynced() {
    if (typeof onSynced !== 'function') return;
    try { onSynced(); } catch {}
  }

  async function syncChatUnlocked(chatId) {
    if (!ensureOpen() || !isChatId(chatId)) return { ok: false, changed: false };
    const chatDir = path.join(getRecordDir(), String(chatId));
    let fileNames = [];
    try {
      const entries = await fs.promises.readdir(chatDir);
      fileNames = entries.filter((n) => TRANSCRIPT_FILE_RE.test(n)).sort();
    } catch (err) {
      if (err && err.code !== 'ENOENT') throw err;
      fileNames = [];
    }

    const tracked = stmt('SELECT file, size, mtime FROM files WHERE chat_id = ?').all(chatId);
    const trackedMap = new Map(tracked.map((r) => [r.file, r]));
    const onDiskSet = new Set(fileNames);
    let changed = false;

    const deleteFileData = (fileName) => {
      stmt('DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE chat_id = ? AND file = ?)').run(chatId, fileName);
      stmt('DELETE FROM chunks WHERE chat_id = ? AND file = ?').run(chatId, fileName);
      stmt('DELETE FROM files WHERE chat_id = ? AND file = ?').run(chatId, fileName);
    };

    const staleFiles = tracked.filter((r) => !onDiskSet.has(r.file));
    if (staleFiles.length) {
      db.transaction(() => {
        for (const row of staleFiles) deleteFileData(row.file);
      })();
      changed = true;
    }

    for (const fileName of fileNames) {
      const fullPath = path.join(chatDir, fileName);
      let stat;
      try {
        stat = await fs.promises.stat(fullPath);
      } catch (err) {
        if (err && err.code === 'ENOENT') continue;
        throw err;
      }
      if (!stat.isFile()) continue;
      const size = Math.floor(stat.size);
      const mtime = Math.floor(stat.mtimeMs);
      const prev = trackedMap.get(fileName);
      if (prev && prev.size === size && prev.mtime === mtime) continue;

      const text = await fs.promises.readFile(fullPath, 'utf8');
      const parsedChunks = chunksOf(text);

      db.transaction(() => {
        const cachedVecs = new Map();
        const existingRows = stmt('SELECT hash, model, vec FROM chunks WHERE chat_id = ? AND file = ? AND vec IS NOT NULL').all(chatId, fileName);
        for (const er of existingRows) {
          if (er.hash && er.vec && !cachedVecs.has(er.hash)) {
            cachedVecs.set(er.hash, { model: er.model, vec: er.vec });
          }
        }

        deleteFileData(fileName);

        const insChunk = stmt(
          'INSERT INTO chunks (chat_id, file, seq, at, stamp, text, hash, model, vec) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        const insFts = stmt('INSERT INTO chunks_fts (rowid, fold, skel) VALUES (?, ?, ?)');
        const findVecByHash = stmt('SELECT model, vec FROM chunks WHERE hash = ? AND vec IS NOT NULL LIMIT 1');

        for (let seq = 0; seq < parsedChunks.length; seq += 1) {
          const c = parsedChunks[seq];
          const chunkSeq = Number.isInteger(c.seq) ? c.seq : seq;
          const hash = c.hash || contentHash(c.text);
          const norm = normalizeForSearch(c.text);
          const vecHit = cachedVecs.get(hash) || findVecByHash.get(hash);
          const info = insChunk.run(
            chatId,
            fileName,
            chunkSeq,
            c.at,
            c.stamp,
            c.text,
            hash,
            vecHit ? vecHit.model : null,
            vecHit ? vecHit.vec : null
          );
          insFts.run(Number(info.lastInsertRowid), norm.fold || '', norm.skel || '');
        }

        stmt('INSERT OR REPLACE INTO files (chat_id, file, size, mtime) VALUES (?, ?, ?, ?)').run(
          chatId,
          fileName,
          size,
          mtime
        );
      })();
      changed = true;
    }

    if (changed) memCache = null;
    return { ok: true, changed };
  }

  function syncChat(chatId) {
    return serialize(async () => {
      try {
        const res = await syncChatUnlocked(chatId);
        if (res.changed) notifySynced();
        return res;
      } catch (err) {
        handleIoError(err, '[ChatIndex] chat index na ho saki:');
        return { ok: false, changed: false, code: 'io' };
      }
    });
  }

  function syncAll() {
    return serialize(async () => {
      if (!ensureOpen()) return { ok: false, changed: 0, chats: 0, code: 'unavailable' };
      try {
        const rootDir = getRecordDir();
        let diskChats = [];
        try {
          const names = await fs.promises.readdir(rootDir);
          for (const name of names) {
            if (!isChatId(name)) continue;
            try {
              const st = await fs.promises.stat(path.join(rootDir, name));
              if (st.isDirectory()) diskChats.push(name);
            } catch {}
          }
        } catch (err) {
          if (err && err.code !== 'ENOENT') throw err;
        }

        const diskSet = new Set(diskChats);
        const dbChatRows = stmt('SELECT DISTINCT chat_id FROM files').all();
        let anyChanged = false;

        const removedChats = dbChatRows.map((r) => r.chat_id).filter((id) => !diskSet.has(id));
        if (removedChats.length) {
          db.transaction(() => {
            for (const id of removedChats) {
              stmt('DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE chat_id = ?)').run(id);
              stmt('DELETE FROM chunks WHERE chat_id = ?').run(id);
              stmt('DELETE FROM files WHERE chat_id = ?').run(id);
            }
          })();
          memCache = null;
          anyChanged = true;
        }

        let changedCount = 0;
        for (const id of diskChats) {
          const res = await syncChatUnlocked(id);
          if (res.changed) {
            changedCount += 1;
            anyChanged = true;
          }
        }
        if (anyChanged) notifySynced();
        return { ok: true, changed: changedCount + removedChats.length, chats: diskChats.length };
      } catch (err) {
        handleIoError(err, '[ChatIndex] sab chats index na ho sakin:');
        return { ok: false, changed: 0, chats: 0, code: 'io' };
      }
    });
  }

  function schedule(chatId) {
    if (!isChatId(chatId)) return;
    pendingChats.add(chatId);
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void flush();
    }, 500);
    debounceTimer.unref?.();
  }

  function flush() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const ids = [...pendingChats];
    pendingChats.clear();
    if (!ids.length) return syncChain;
    return serialize(async () => {
      let anyChanged = false;
      for (const id of ids) {
        try {
          const res = await syncChatUnlocked(id);
          if (res.changed) anyChanged = true;
        } catch (err) {
          handleIoError(err, '[ChatIndex] queued chat index na ho saki:');
        }
      }
      if (anyChanged) notifySynced();
    });
  }

  function removeChat(chatId) {
    return serialize(async () => {
      pendingChats.delete(chatId);
      if (!ensureOpen() || !isChatId(chatId)) return { ok: true };
      try {
        db.transaction(() => {
          stmt('DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE chat_id = ?)').run(chatId);
          stmt('DELETE FROM chunks WHERE chat_id = ?').run(chatId);
          stmt('DELETE FROM files WHERE chat_id = ?').run(chatId);
        })();
        memCache = null;
        return { ok: true };
      } catch (err) {
        handleIoError(err, '[ChatIndex] chat index se delete na ho saki:');
        return { ok: false, code: 'io' };
      }
    });
  }

  function scrub(keepChats = []) {
    return serialize(async () => {
      const keep = new Set(Array.isArray(keepChats) ? keepChats.filter(isChatId) : []);
      if (!keep.size) pendingChats.clear();
      else {
        for (const id of [...pendingChats]) {
          if (!keep.has(id)) pendingChats.delete(id);
        }
      }
      if (!ensureOpen()) return { ok: true };
      try {
        db.transaction(() => {
          if (!keep.size) {
            stmt('DELETE FROM chunks_fts').run();
            stmt('DELETE FROM chunks').run();
            stmt('DELETE FROM files').run();
          } else {
            const ids = stmt('SELECT DISTINCT chat_id FROM files').all().map((r) => r.chat_id);
            for (const id of ids) {
              if (keep.has(id)) continue;
              stmt('DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE chat_id = ?)').run(id);
              stmt('DELETE FROM chunks WHERE chat_id = ?').run(id);
              stmt('DELETE FROM files WHERE chat_id = ?').run(id);
            }
          }
        })();
        memCache = null;
        try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch {}
        return { ok: true };
      } catch (err) {
        handleIoError(err, '[ChatIndex] saaf karne mein kharabi:');
        return { ok: false, code: 'io' };
      }
    });
  }

  function searchWords(query, { chatId, limit = 8, before } = {}) {
    if (!ensureOpen()) return { ok: false, code: 'unavailable', hits: [] };
    try {
      const tokens = queryTokens(query);
      if (!tokens.length) return { ok: true, hits: [] };
      const ftsExpr = buildFtsMatchQuery(tokens);
      if (!ftsExpr) return { ok: true, hits: [] };

      const cap = Math.max(1, Math.min(50, Math.floor(Number(limit) || 8)));
      const fetchCap = Math.min(200, cap * 4);
      const cutoff = Number(before) > 0 ? Number(before) : 0;

      const clauses = ['chunks_fts MATCH ?'];
      const params = [ftsExpr];
      if (chatId && isChatId(chatId)) {
        clauses.push('c.chat_id = ?');
        params.push(chatId);
      }
      if (cutoff > 0) {
        clauses.push('c.at < ?');
        params.push(cutoff);
      }
      params.push(fetchCap);

      const sql = `
        SELECT c.id, c.chat_id, c.file, c.seq, c.at, c.stamp, c.text,
               bm25(chunks_fts) AS rank, f.fold AS fts_fold, f.skel AS fts_skel
        FROM chunks_fts f
        JOIN chunks c ON c.id = f.rowid
        WHERE ${clauses.join(' AND ')}
        ORDER BY rank ASC, c.at DESC, c.id DESC
        LIMIT ?
      `;
      const rows = stmt(sql).all(...params);
      const mapped = rows.map((r) => {
        const words = computeWordCoverage(tokens, r.fts_fold, r.fts_skel);
        const bm = Math.max(0.01, -Number(r.rank || 0));
        const score = bm * (0.4 + 0.6 * words);
        return mapChunkRow(r, {
          score,
          words,
          cos: 0,
        });
      });

      mapped.sort((a, b) => {
        if (Math.abs(b.words - a.words) > 0.15) return b.words - a.words;
        return b.score - a.score;
      });

      return { ok: true, hits: mapped.slice(0, cap) };
    } catch (err) {
      handleIoError(err, '[ChatIndex] lafzon ki talash na ho saki:');
      return { ok: false, code: 'io', hits: [] };
    }
  }

  function ensureVectorCache(model) {
    const m = String(model || '');
    if (memCache && memCache.model === m) return memCache;
    const rows = stmt(
      'SELECT id, chat_id, at, vec FROM chunks WHERE model = ? AND vec IS NOT NULL'
    ).all(m);

    if (!rows.length) {
      memCache = { model: m, count: 0, dim: 0, ids: [], chatOf: [], chats: [], at: [], norms: new Float64Array(0), data: new Int8Array(0) };
      return memCache;
    }

    const firstView = asInt8View(rows[0].vec);
    const dim = firstView ? firstView.length : 0;
    if (!dim) {
      memCache = { model: m, count: 0, dim: 0, ids: [], chatOf: [], chats: [], at: [], norms: new Float64Array(0), data: new Int8Array(0) };
      return memCache;
    }

    const valid = [];
    for (const r of rows) {
      const view = asInt8View(r.vec, dim);
      if (view) valid.push({ id: r.id, chatId: r.chat_id, at: r.at, view });
    }

    const count = valid.length;
    const ids = new Array(count);
    const chatOf = new Int32Array(count);
    const chatIndexMap = new Map();
    const chats = [];
    const at = new Float64Array(count);
    const norms = new Float64Array(count);
    const data = new Int8Array(count * dim);

    for (let i = 0; i < count; i += 1) {
      const row = valid[i];
      ids[i] = row.id;
      let ci = chatIndexMap.get(row.chatId);
      if (ci === undefined) {
        ci = chats.length;
        chats.push(row.chatId);
        chatIndexMap.set(row.chatId, ci);
      }
      chatOf[i] = ci;
      at[i] = row.at;
      const offset = i * dim;
      let sq = 0;
      for (let j = 0; j < dim; j += 1) {
        const v = row.view[j];
        data[offset + j] = v;
        sq += v * v;
      }
      norms[i] = Math.sqrt(sq) || 1;
    }

    memCache = { model: m, count, dim, ids, chatOf, chats, at, norms, data };
    return memCache;
  }

  function searchMeaning(queryVec, model, {
    chatId,
    limit = 8,
    before,
    wordBonus = DEFAULT_WORD_BONUS,
    query,
  } = {}) {
    if (!ensureOpen()) return { ok: false, code: 'unavailable', hits: [], nearest: null, embedded: 0 };
    try {
      const cache = ensureVectorCache(model);
      const qArr = Array.isArray(queryVec) || ArrayBuffer.isView(queryVec) ? queryVec : [];
      if (!cache.count || qArr.length !== cache.dim) {
        return { ok: true, hits: [], nearest: null, embedded: cache.count };
      }

      const targetChatIdx = chatId && isChatId(chatId) ? cache.chats.indexOf(chatId) : -2;
      if (targetChatIdx === -1) {
        return { ok: true, hits: [], nearest: null, embedded: cache.count };
      }
      const cutoff = Number(before) > 0 ? Number(before) : Infinity;

      let qSq = 0;
      for (let j = 0; j < cache.dim; j += 1) {
        const v = Number(qArr[j]) || 0;
        qSq += v * v;
      }
      const qNorm = Math.sqrt(qSq) || 1;

      const scored = [];
      for (let i = 0; i < cache.count; i += 1) {
        if (targetChatIdx >= 0 && cache.chatOf[i] !== targetChatIdx) continue;
        if (cache.at[i] >= cutoff) continue;
        let dot = 0;
        const off = i * cache.dim;
        for (let j = 0; j < cache.dim; j += 1) {
          dot += (Number(qArr[j]) || 0) * cache.data[off + j];
        }
        const cos = dot / (qNorm * cache.norms[i]);
        scored.push([i, cos]);
      }

      if (!scored.length) {
        return { ok: true, hits: [], nearest: null, embedded: cache.count };
      }

      scored.sort((a, b) => b[1] - a[1]);
      const cap = Math.max(1, Math.min(50, Math.floor(Number(limit) || 8)));
      const bonusWeight = Math.max(0, Number(wordBonus) || 0);
      const tokens = query ? queryTokens(query) : [];

      const topId = cache.ids[scored[0][0]];
      const topRow = stmt('SELECT id, chat_id, file, seq, at, stamp, text FROM chunks WHERE id = ?').get(topId);
      const nearest = topRow ? mapChunkRow(topRow, { cos: scored[0][1] }) : null;

      let candidates = scored.slice(0, Math.min(scored.length, Math.max(cap * 3, 24)));
      let ftsMatchMap = new Map();
      if (tokens.length && bonusWeight > 0) {
        const ftsRes = searchWords(query, { chatId, limit: cap * 3, before });
        if (ftsRes.ok) {
          ftsMatchMap = new Map(ftsRes.hits.map((h) => [h.id, h.words]));
        }
      }

      const reranked = candidates.map(([idx, cos]) => {
        const id = cache.ids[idx];
        const w = ftsMatchMap.get(id) || 0;
        return [idx, cos, cos + bonusWeight * w, w];
      });
      reranked.sort((a, b) => b[2] - a[2]);

      const hits = [];
      for (const [idx, cos, score, words] of reranked.slice(0, cap)) {
        const row = stmt('SELECT id, chat_id, file, seq, at, stamp, text FROM chunks WHERE id = ?').get(cache.ids[idx]);
        if (row) hits.push(mapChunkRow(row, { cos, score, words }));
      }
      return { ok: true, hits, nearest, embedded: cache.count };
    } catch (err) {
      handleIoError(err, '[ChatIndex] matlab ki talash na ho saki:');
      return { ok: false, code: 'io', hits: [], nearest: null, embedded: 0 };
    }
  }

  function around(id, { before = 1, after = 1 } = {}) {
    if (!ensureOpen()) return [];
    try {
      const target = stmt('SELECT chat_id, file, seq FROM chunks WHERE id = ?').get(id);
      if (!target) return [];
      const b = Math.max(0, Math.floor(Number(before) || 0));
      const a = Math.max(0, Math.floor(Number(after) || 0));
      const rows = stmt(
        'SELECT id, chat_id, file, seq, at, stamp, text FROM chunks WHERE chat_id = ? AND file = ? AND seq BETWEEN ? AND ? ORDER BY seq ASC'
      ).all(target.chat_id, target.file, target.seq - b, target.seq + a);
      return rows.map((r) => mapChunkRow(r));
    } catch (err) {
      handleIoError(err, '[ChatIndex] aas paas ke tukre na mil sake:');
      return [];
    }
  }

  function stats() {
    if (!ensureOpen()) return { ok: false, code: 'unavailable' };
    try {
      return {
        ok: true,
        chats: stmt('SELECT count(distinct chat_id) n FROM chunks').get().n,
        files: stmt('SELECT count(*) n FROM files').get().n,
        chunks: stmt('SELECT count(*) n FROM chunks').get().n,
        words: stmt('SELECT count(*) n FROM chunks_fts').get().n,
        embedded: stmt('SELECT count(*) n FROM chunks WHERE vec IS NOT NULL').get().n,
      };
    } catch (err) {
      handleIoError(err, '[ChatIndex] ginti na ho saki:');
      return { ok: false, code: 'io' };
    }
  }

  function pending(model, { limit = 16, now = Date.now() } = {}) {
    if (!ensureOpen()) return [];
    try {
      const cap = Math.max(1, Math.min(64, Math.floor(Number(limit) || 16)));
      const refNow = Number(now) || Date.now();
      const rows = stmt(
        'SELECT id, chat_id, file, seq, text FROM chunks WHERE model IS NULL OR model != ? ORDER BY at DESC, id DESC LIMIT ?'
      ).all(String(model || ''), cap + 8);
      const out = [];
      for (const r of rows) {
        if (!String(r.file || '').startsWith('earlier-')) {
          const maxRow = stmt('SELECT max(seq) m FROM chunks WHERE chat_id = ? AND file = ?').get(r.chat_id, r.file);
          if (maxRow && r.seq === maxRow.m) {
            const fileRow = stmt('SELECT mtime FROM files WHERE chat_id = ? AND file = ?').get(r.chat_id, r.file);
            if (fileRow && refNow - Number(fileRow.mtime || 0) < settleMs) {
              continue;
            }
          }
        }
        out.push({ id: r.id, text: r.text });
        if (out.length >= cap) break;
      }
      return out;
    } catch (err) {
      logger.warn('[ChatIndex] baqi tukre na mil sake:', err?.message || err);
      return [];
    }
  }

  function setVectors(items = [], model) {
    if (!ensureOpen()) return { ok: false, code: 'unavailable', saved: 0 };
    try {
      const m = String(model || '');
      let saved = 0;
      db.transaction(() => {
        const upd = stmt('UPDATE chunks SET model = ?, vec = ? WHERE id = ?');
        for (const item of Array.isArray(items) ? items : []) {
          const buf = quantizeInt8(item?.vec);
          if (!buf) continue;
          const info = upd.run(m, buf, item.id);
          if (info.changes > 0) saved += 1;
        }
      })();
      if (saved > 0) memCache = null;
      return { ok: true, saved };
    } catch (err) {
      handleIoError(err, '[ChatIndex] vectors mehfooz na ho sake:');
      return { ok: false, code: 'io', saved: 0 };
    }
  }

  function vectorStats(model) {
    if (!ensureOpen()) return { ok: false, code: 'unavailable' };
    try {
      const total = stmt('SELECT count(*) n FROM chunks').get().n;
      const done = stmt('SELECT count(*) n FROM chunks WHERE model = ? AND vec IS NOT NULL').get(String(model || '')).n;
      return { ok: true, total, done, left: Math.max(0, total - done) };
    } catch (err) {
      handleIoError(err, '[ChatIndex] vector ginti na ho saki:');
      return { ok: false, code: 'io' };
    }
  }

  function knownModel() {
    if (!ensureOpen()) return null;
    try {
      const row = stmt('SELECT model FROM chunks WHERE model IS NOT NULL AND vec IS NOT NULL LIMIT 1').get();
      return row?.model || null;
    } catch {
      return null;
    }
  }

  async function shutdown() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    await flush();
    closeDb();
  }

  return {
    isReady,
    syncChat,
    syncAll,
    schedule,
    flush,
    removeChat,
    scrub,
    searchWords,
    searchMeaning,
    around,
    stats,
    pending,
    setVectors,
    vectorStats,
    knownModel,
    shutdown,
  };
}

module.exports = {
  createChatIndex,
  SCHEMA_VERSION,
  SETTLE_MS,
  quantizeInt8,
  buildFtsMatchQuery,
};
