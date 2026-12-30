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
    _chatIndex = createChatIndex({ chatHistory: _chatHistory });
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

  handle('chat-history:clear', async (_ev, { chatId } = {}) => {
    const { chatHistory, chatCarry } = ensureServices();
    chatCarry.clear(chatId);
    return chatHistory.clear(chatId);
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

module.exports = { registerChatHandlers };
