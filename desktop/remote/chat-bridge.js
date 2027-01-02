'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DELTA_BATCH_MS = 50;

class RemoteChatBridge {
  constructor({ chatsPath, runBrain, emitToDevice } = {}) {
    this.chatsPath = chatsPath;
    this.runBrain = runBrain;
    this.emitToDevice = emitToDevice || (() => {});
    this.activeControllers = new Map();
  }

  _readChats() {
    try {
      if (!this.chatsPath || !fs.existsSync(this.chatsPath)) return [];
      const parsed = JSON.parse(fs.readFileSync(this.chatsPath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }

  _writeChats(chats) {
    if (!this.chatsPath) return;
    fs.mkdirSync(path.dirname(this.chatsPath), { recursive: true });
    const tmp = `${this.chatsPath}.remote.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(chats), 'utf8');
    fs.renameSync(tmp, this.chatsPath);
  }

  listConversations(query = '') {
    const q = String(query || '').trim().toLowerCase();
    const mapped = this._readChats().map((c) => ({
      id: c.id,
      title: c.title || 'New Chat',
      updatedAt: c.updatedAt || c.createdAt || 0,
      messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
    }));
    return q ? mapped.filter((c) => String(c.title).toLowerCase().includes(q)) : mapped;
  }

  getConversation(conversationId) { return this._readChats().find((c) => c.id === conversationId) || null; }

  createConversation(title = 'New Chat') {
    const chats = this._readChats();
    const conv = { id: crypto.randomUUID(), title, createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
    chats.unshift(conv);
    this._writeChats(chats);
    return conv;
  }

  appendMessage(conversationId, role, text, meta = {}) {
    const chats = this._readChats();
    let conv = chats.find((c) => c.id === conversationId);
    if (!conv) {
      conv = { id: conversationId || crypto.randomUUID(), title: String(text || 'New Chat').slice(0, 48), createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
      chats.unshift(conv);
    }
    if (!Array.isArray(conv.messages)) conv.messages = [];
    const msg = { id: crypto.randomUUID(), role, text: String(text || ''), ts: Date.now() };
    if (meta && meta.spoken) msg.spoken = true;
    conv.messages.push(msg);
    if (conv.messages.length === 1 && role === 'user') conv.title = String(text || 'New Chat').slice(0, 48);
    conv.updatedAt = Date.now();
    this._writeChats(chats);
    return conv;
  }

  stop(conversationId) {
    const ctrl = this.activeControllers.get(conversationId);
    if (!ctrl) return false;
    ctrl.abort();
    this.activeControllers.delete(conversationId);
    return true;
  }

  async handleSend({ deviceId, conversationId, text, attachments = [] }) {
    const convId = conversationId || this.createConversation(String(text || '').slice(0, 48)).id;
    this.appendMessage(convId, 'user', text);
    this.emitToDevice(deviceId, 'chat.ack', { conversationId: convId });
    const ctrl = new AbortController();
    this.activeControllers.set(convId, ctrl);
    let pendingDelta = '';
    let flushTimer = null;
    const flush = () => {
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      if (pendingDelta) {
        const chunk = pendingDelta;
        pendingDelta = '';
        this.emitToDevice(deviceId, 'chat.delta', { conversationId: convId, delta: chunk });
      }
    };
    try {
      const reply = await this.runBrain({
        conversationId: convId, text, attachments, signal: ctrl.signal,
        onDelta: (d) => { pendingDelta += String(d || ''); if (!flushTimer) { flushTimer = setTimeout(flush, DELTA_BATCH_MS); if (flushTimer.unref) flushTimer.unref(); } },
        onToolStatus: (label) => this.emitToDevice(deviceId, 'chat.tool_status', { conversationId: convId, label: String(label || '') }),
      });
      flush();
      const finalText = String(reply || '');
      this.appendMessage(convId, 'assistant', finalText);
      this.emitToDevice(deviceId, 'chat.done', { conversationId: convId, text: finalText });
      return { ok: true, conversationId: convId, text: finalText };
    } catch (err) {
      flush();
      const msg = ctrl.signal.aborted ? 'Stopped.' : (err?.message || 'Reply failed');
      this.emitToDevice(deviceId, 'chat.done', { conversationId: convId, text: msg, aborted: ctrl.signal.aborted });
      return { ok: !ctrl.signal.aborted, conversationId: convId, text: msg };
    } finally {
      this.activeControllers.delete(convId);
    }
  }
}

module.exports = { RemoteChatBridge, DELTA_BATCH_MS };
