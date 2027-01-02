'use strict';

// ═══════════════════════════════════════════════════════════════
//  Session files — Agent SDK session logs & staged attachments
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUBDIRS = ['session-env', 'file-history', 'tasks', 'todos'];
const STAGED_FILES_DIR = 'voice-beta-attachments';

function sessionId(raw) {
  const s = String(raw || '').trim();
  return SESSION_ID.test(s) ? s : '';
}

function sessionExists(sessionsDir, id) {
  const sid = sessionId(id);
  if (!sessionsDir || !sid) return false;
  if (fs.existsSync(path.join(sessionsDir, `${sid}.jsonl`))) return true;
  const sub = path.join(sessionsDir, sid);
  return fs.existsSync(sub);
}

function listSessions(sessionsDir) {
  const out = [];
  if (!sessionsDir) return out;
  let entries;
  try {
    entries = fs.readdirSync(sessionsDir, { withFileTypes: true });
  } catch {
    return out;
  }
  const seen = new Set();
  for (const ent of entries) {
    let id = '';
    if (ent.isFile() && ent.name.endsWith('.jsonl')) {
      id = sessionId(ent.name.slice(0, -6));
    } else if (ent.isDirectory()) {
      id = sessionId(ent.name);
    }
    if (!id || seen.has(id)) continue;
    seen.add(id);
    let mtimeMs = 0;
    try { mtimeMs = fs.statSync(path.join(sessionsDir, ent.name)).mtimeMs || 0; } catch {}
    out.push({ id, mtimeMs });
  }
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out;
}

function removeSession(sessionsDir, id, logger = console) {
  return removeSessions(sessionsDir, [id], logger);
}

function removeSessions(sessionsDir, ids, logger = console) {
  const targets = [...new Set((Array.isArray(ids) ? ids : []).map(sessionId).filter(Boolean))];
  if (!sessionsDir || !targets.length) return 0;
  let removed = 0;
  const parent = path.dirname(sessionsDir);
  for (const sid of targets) {
    for (const candidate of [
      path.join(sessionsDir, `${sid}.jsonl`),
      path.join(sessionsDir, sid),
    ]) {
      if (fs.existsSync(candidate)) {
        try {
          fs.rmSync(candidate, { recursive: true, force: true });
          removed += 1;
        } catch (err) {
          logger.warn('[Sessions] session ki file mit na saki:', err?.message || err);
        }
      }
    }
  }
  const prefixLen = 36;
  const targetSet = new Set(targets);
  for (const sub of SUBDIRS) {
    const dir = path.join(parent, sub);
    let items;
    try { items = fs.readdirSync(dir); } catch { continue; }
    for (const name of items) {
      const head = sessionId(name.slice(0, prefixLen));
      if (!head || !targetSet.has(head)) continue;
      const tail = name.slice(prefixLen);
      if (!tail || tail.startsWith('.') || tail.startsWith('-')) {
        try {
          fs.rmSync(path.join(dir, name), { recursive: true, force: true });
          removed += 1;
        } catch (err) {
          logger.warn('[Sessions] session ki file mit na saki:', err?.message || err);
        }
      }
    }
  }
  return removed;
}

function removeStagedFiles(userDataDir, logger = console) {
  if (!userDataDir) return 0;
  let removed = 0;
  for (const dirName of [STAGED_FILES_DIR, 'staged_session_files']) {
    const dir = path.join(userDataDir, dirName);
    let items;
    try { items = fs.readdirSync(dir); } catch { continue; }
    for (const name of items) {
      try {
        fs.rmSync(path.join(dir, name), { recursive: true, force: true });
        removed += 1;
      } catch (err) {
        logger.warn('[Sessions] rakhi hui file mit na saki:', err?.message || err);
      }
    }
  }
  return removed;
}

function createSessionFiles({ userDataDir } = {}) {
  const stageDir = path.join(userDataDir, 'staged_session_files');

  function stage(files = []) {
    fs.mkdirSync(stageDir, { recursive: true });
    const staged = [];
    for (const f of Array.isArray(files) ? files : []) {
      const src = typeof f === 'string' ? f : f?.path;
      if (!src || !fs.existsSync(src)) continue;
      const dest = path.join(stageDir, `${Date.now()}_${path.basename(src)}`);
      fs.copyFileSync(src, dest);
      staged.push({ originalPath: src, stagedPath: dest, name: path.basename(src) });
    }
    return { ok: true, staged };
  }

  function clear() {
    if (fs.existsSync(stageDir)) {
      for (const f of fs.readdirSync(stageDir)) {
        try { fs.unlinkSync(path.join(stageDir, f)); } catch {}
      }
    }
    return { ok: true };
  }

  return { stage, clear, stageDir };
}

module.exports = {
  SESSION_ID,
  STAGED_FILES_DIR,
  sessionId,
  sessionExists,
  listSessions,
  removeSession,
  removeSessions,
  removeStagedFiles,
  createSessionFiles,
};
