'use strict';

const fs = require('fs');
const path = require('path');
const { isChatId } = require('./chat-history');

const MAX_SUMMARY_CHARS = 4000;

function createChatCarry({ getDir, logger = console } = {}) {
  if (typeof getDir !== 'function') {
    throw new Error('createChatCarry: getDir is required');
  }

  function carryDir() {
    const dir = path.join(getDir(), 'carry');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function carryFile(chatId) {
    if (!isChatId(chatId)) throw new Error('invalid_chat_id');
    return path.join(carryDir(), `${chatId}.json`);
  }

  function cleanState(raw = {}) {
    return {
      version: 1,
      summary: String(raw.summary || '').slice(0, MAX_SUMMARY_CHARS),
      foldAt: Number.isFinite(Number(raw.foldAt)) ? Number(raw.foldAt) : 0,
      through: Number.isFinite(Number(raw.through)) ? Number(raw.through) : 0,
      caughtUp: Boolean(raw.caughtUp),
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
    };
  }

  function read(chatId) {
    try {
      const file = carryFile(chatId);
      if (!fs.existsSync(file)) return { ok: true, state: cleanState({}) };
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { ok: true, state: cleanState(parsed) };
    } catch (err) {
      logger.warn('[ChatCarry] read failed:', err?.message || err);
      return { ok: false, error: err?.message || 'read_failed' };
    }
  }

  function update(chatId, patch = {}) {
    try {
      const current = read(chatId);
      const next = cleanState({
        ...(current.ok ? current.state : {}),
        ...(patch && typeof patch === 'object' ? patch : {}),
        updatedAt: Date.now(),
      });
      const file = carryFile(chatId);
      fs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf8');
      return { ok: true, state: next };
    } catch (err) {
      logger.warn('[ChatCarry] update failed:', err?.message || err);
      return { ok: false, error: err?.message || 'write_failed' };
    }
  }

  function clear(chatId) {
    const dir = carryDir();
    if (chatId) {
      const file = carryFile(chatId);
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return { ok: true };
    }
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.json')) {
        fs.unlinkSync(path.join(dir, f));
      }
    }
    return { ok: true };
  }

  return { read, update, clear, MAX_SUMMARY_CHARS };
}

module.exports = { createChatCarry, MAX_SUMMARY_CHARS };
