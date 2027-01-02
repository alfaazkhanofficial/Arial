'use strict';

// ═══════════════════════════════════════════════════════════════
//  Chat Clear — Atomic cleanup across history, transcripts, carry, FTS5, and SDK sessions
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const { isChatId, writeWhole } = require('./chat-history');
const { sessionId, listSessions, removeSessions, removeStagedFiles } = require('./session-files');

function readChatsList(chatsPath) {
  if (!chatsPath) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(chatsPath, 'utf8'));
    if (Array.isArray(raw)) return { format: 'array', items: raw, raw };
    if (raw && typeof raw === 'object' && Array.isArray(raw.chats)) {
      return { format: 'object', items: raw.chats, raw };
    }
  } catch {}
  return null;
}

async function writeChatsList(chatsPath, parsed, keptItems) {
  if (!chatsPath || !parsed) return;
  try {
    const payload = parsed.format === 'array'
      ? keptItems
      : { ...parsed.raw, chats: keptItems };
    await writeWhole(chatsPath, `${JSON.stringify(payload, null, 2)}\n`);
  } catch {}
}

function createChatClear({
  chatHistory,
  chatTranscripts,
  chatCarry,
  chatIndex,
  getUserDataDir,
  getSessionsDir,
  getChatsPath,
  logger = console,
} = {}) {
  if (!chatHistory) throw new Error('createChatClear: chatHistory is required');

  const safeDir = (fn) => {
    try { return typeof fn === 'function' ? fn() : ''; } catch { return ''; }
  };

  async function clearChat(chatId, { sessions = [] } = {}) {
    if (!isChatId(chatId)) {
      return { ok: false, error: 'Invalid chatId' };
    }

    const histRes = await Promise.resolve(chatHistory.clear(chatId));
    await chatTranscripts?.clear?.(chatId);
    chatCarry?.clear?.(chatId);
    await chatIndex?.removeChat?.(chatId);

    const sessDir = safeDir(getSessionsDir);
    const chatsPath = safeDir(getChatsPath);
    const parsedChats = readChatsList(chatsPath);

    const toRemoveSess = new Set(
      (Array.isArray(sessions) ? sessions : []).map(sessionId).filter(Boolean)
    );
    const directSid = sessionId(chatId);
    if (directSid) toRemoveSess.add(directSid);

    if (parsedChats) {
      const target = parsedChats.items.find((c) => c && c.id === chatId);
      const betaSid = sessionId(target?.betaSession);
      if (betaSid) toRemoveSess.add(betaSid);
    }

    let removedSessions = 0;
    if (sessDir && toRemoveSess.size) {
      removedSessions = removeSessions(sessDir, [...toRemoveSess], logger);
    }

    return {
      ok: histRes?.ok !== false,
      chatId,
      removedSessions,
    };
  }

  async function clearAll({
    characterId = '',
    keepChats = [],
    keepSessions = [],
    protect = [],
  } = {}) {
    const charFilter = typeof characterId === 'string' ? characterId : '';
    const keepChatSet = new Set((Array.isArray(keepChats) ? keepChats : []).filter(isChatId));
    const keepSessionSet = new Set((Array.isArray(keepSessions) ? keepSessions : []).map(sessionId).filter(Boolean));
    const protectIds = Array.isArray(protect) ? protect : [];

    for (const p of protectIds) {
      const sid = sessionId(p);
      if (sid) keepSessionSet.add(sid);
    }

    const sessDir = safeDir(getSessionsDir);
    const userDataDir = safeDir(getUserDataDir);
    const chatsPath = safeDir(getChatsPath);
    const parsedChats = readChatsList(chatsPath);
    const existingSessions = sessDir ? listSessions(sessDir) : [];

    if (parsedChats) {
      const nextChats = [];
      for (const item of parsedChats.items) {
        if (!item || typeof item !== 'object') continue;
        const matchesChar = charFilter && item.characterId === charFilter;
        const isProtected = protectIds.includes(item.id) || keepChatSet.has(item.id) || (charFilter && !matchesChar);
        if (isProtected) {
          if (isChatId(item.id)) keepChatSet.add(item.id);
          const s1 = sessionId(item.id);
          const s2 = sessionId(item.betaSession);
          if (s1) keepSessionSet.add(s1);
          if (s2) keepSessionSet.add(s2);
          nextChats.push(item);
        }
      }
      await writeChatsList(chatsPath, parsedChats, nextChats);
    }

    const keepChatsList = [...keepChatSet];
    const histRes = await Promise.resolve(
      typeof chatHistory.clearHistory === 'function'
        ? chatHistory.clearHistory(null, { characterId: charFilter, keepChats: keepChatsList })
        : chatHistory.clear(null, { keepChats: keepChatsList })
    );
    await chatTranscripts?.clear?.(null, { keepChats: keepChatsList, legacyGone: !keepChatsList.length && !charFilter });
    chatCarry?.clear?.(null, { keepChats: keepChatsList });
    await chatIndex?.scrub?.(keepChatsList);

    const sessionsToDelete = existingSessions
      .map((s) => (typeof s === 'string' ? s : s?.id))
      .filter((sid) => sid && !keepSessionSet.has(sid));
    const removedSessions = sessDir ? removeSessions(sessDir, sessionsToDelete, logger) : 0;
    const removedStaged = !keepChatsList.length && userDataDir ? removeStagedFiles(userDataDir, logger) : 0;

    return {
      ok: histRes?.ok !== false,
      removedSessions,
      removedStaged,
      keptChats: keepChatsList.length,
    };
  }

  async function clear(chatIdOrOpts, maybeOpts = {}) {
    if (typeof chatIdOrOpts === 'string' && chatIdOrOpts.trim()) {
      return clearChat(chatIdOrOpts.trim(), maybeOpts);
    }
    if (chatIdOrOpts && typeof chatIdOrOpts === 'object' && typeof chatIdOrOpts.chatId === 'string' && chatIdOrOpts.chatId.trim()) {
      return clearChat(chatIdOrOpts.chatId.trim(), chatIdOrOpts);
    }
    return clearAll(chatIdOrOpts && typeof chatIdOrOpts === 'object' ? chatIdOrOpts : maybeOpts);
  }

  return {
    clear,
    clearChat,
    clearAll,
  };
}

module.exports = { createChatClear };
