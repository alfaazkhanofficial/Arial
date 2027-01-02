'use strict';

const path = require('path');
const { app, ipcMain } = require('electron');
const { createChatHistory } = require('../../services/chat-history');
const { createChatCarry } = require('../../services/chat-carry');
const { createChatIndex } = require('../../services/chat-index');

let _chatHistory = null;
let _chatCarry = null;
let _chatIndex = null;

function ensureServices() {
  if (!_chatHistory) {
    const getDir = () => path.join(app.getPath('userData'), 'chat_store');
    _chatHistory = createChatHistory({ getDir });
    _chatCarry = createChatCarry({ getDir });
    _chatIndex = createChatIndex({
      chatHistory: _chatHistory,
      chatCarry: _chatCarry,
      getDir,
      getRecordDir: () => path.join(app.getPath('userData'), 'chat-transcripts'),
      getStatePath: () => path.join(app.getPath('userData'), 'chat-transcripts', 'state.json'),
      getDbPath: () => path.join(app.getPath('userData'), 'chat-index.sqlite'),
      getUserDataDir: () => app.getPath('userData'),
      getSessionsDir: () => path.join(app.getPath('userData'), 'sessions'),
      getChatsPath: () => path.join(app.getPath('userData'), 'chats.json'),
    });
  }
  return { chatHistory: _chatHistory, chatCarry: _chatCarry, chatIndex: _chatIndex };
}

function registerChatHandlers() {
  const handle = (channel, fn) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, fn);
  };

  handle('chat-history:append', async (_ev, { chatId, entries, entry } = {}) => {
    const { chatHistory } = ensureServices();
    return chatHistory.append(chatId, entries || entry);
  });

  handle('chat-archive:append', async (_ev, { chatId, entries, entry } = {}) => {
    const { chatHistory } = ensureServices();
    return chatHistory.appendArchive(chatId, entries || entry);
  });

  handle('chat-history:read', async (_ev, { chatId, limit, offset, before } = {}) => {
    const { chatHistory } = ensureServices();
    return chatHistory.read(chatId, { limit, offset, before });
  });

  handle('chat-history:clear', async (_ev, args = {}) => {
    const { chatIndex } = ensureServices();
    const { chatId, characterId, keepChats, keepSessions, protect, sessions } = args || {};
    if (chatId) {
      return await chatIndex.clear(chatId, { sessions });
    }
    return await chatIndex.clearAll({ characterId, keepChats, keepSessions, protect });
  });

  handle('chat-history:clear-all', async (_ev, args = {}) => {
    const { chatIndex } = ensureServices();
    return await chatIndex.clearAll(args || {});
  });

  handle('chat-recall:stats', async () => {
    const { chatIndex } = ensureServices();
    await chatIndex.flush();
    return chatIndex.stats();
  });

  handle('chat-history:import-legacy', async (_ev, { chats } = {}) => {
    const { chatHistory } = ensureServices();
    return chatHistory.importLegacy(chats);
  });

  handle('chat-carry:read', async (_ev, { chatId } = {}) => {
    const { chatCarry } = ensureServices();
    return chatCarry.read(chatId);
  });

  handle('chat-carry:update', async (_ev, { chatId, patch } = {}) => {
    const { chatCarry } = ensureServices();
    return chatCarry.update(chatId, patch);
  });

  handle('chat-recall:search', async (_ev, { query, chatId, limit } = {}) => {
    const { chatIndex } = ensureServices();
    return chatIndex.search({ query, chatId, limit });
  });

  handle('chat-recall:auto', async (_ev, { prompt, text, chatId, limit } = {}) => {
    const { chatIndex } = ensureServices();
    return chatIndex.autoRecall({ prompt, text, chatId, limit });
  });
}

async function shutdownChatServices() {
  if (_chatIndex && typeof _chatIndex.shutdown === 'function') {
    await _chatIndex.shutdown();
  }
}

module.exports = { registerChatHandlers, ensureServices, shutdownChatServices };
