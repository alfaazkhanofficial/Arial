'use strict';

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9\u00C0-\u024F]+/)
    .filter((t) => t.length >= 2);
}

function createChatIndex({ chatHistory } = {}) {
  if (!chatHistory) {
    throw new Error('createChatIndex: chatHistory is required');
  }

  function scoreDocument(tokens, queryTokens, ts) {
    if (!tokens.length || !queryTokens.length) return 0;
    const freq = new Map();
    for (const tok of tokens) {
      freq.set(tok, (freq.get(tok) || 0) + 1);
    }
    let hits = 0;
    let tfSum = 0;
    for (const qt of queryTokens) {
      const c = freq.get(qt) || 0;
      if (c > 0) {
        hits += 1;
        tfSum += c / (c + 1.2);
      }
    }
    if (hits === 0) return 0;
    const coverage = hits / queryTokens.length;
    const ageDays = Math.max(0, (Date.now() - (Number(ts) || 0)) / 86400000);
    const recencyBoost = 1 / (1 + ageDays * 0.05);
    return Number(((coverage * 2 + tfSum) * recencyBoost).toFixed(4));
  }

  function search({ query = '', chatId = '', limit = 20 } = {}) {
    const qTokens = tokenize(query);
    if (!qTokens.length) return { ok: true, matches: [] };
    const ids = chatId && chatHistory.isChatId(chatId) ? [chatId] : chatHistory.listChatIds();
    const results = [];
    for (const id of ids) {
      const entries = chatHistory.readAll(id);
      for (const entry of entries) {
        const tokens = tokenize(entry.text);
        const score = scoreDocument(tokens, qTokens, entry.ts);
        if (score > 0) {
          results.push({
            chatId: id,
            id: entry.id,
            role: entry.role,
            text: String(entry.text || '').slice(0, 320),
            ts: entry.ts,
            score,
          });
        }
      }
    }
    results.sort((a, b) => b.score - a.score || b.ts - a.ts);
    return { ok: true, matches: results.slice(0, Math.max(1, Number(limit) || 20)) };
  }

  function autoRecall({ prompt = '', text = '', chatId = '', limit = 6 } = {}) {
    const q = String(text || prompt || '').trim();
    if (!q) return { ok: true, note: null, recalled: [] };
    const res = search({ query: q, chatId, limit });
    const recalled = res.matches.filter((m) => m.score >= 0.4);
    const note = recalled.length
      ? recalled.map((m) => `[${m.role}] ${m.text}`).join('\n')
      : null;
    return { ok: true, note, recalled };
  }

  return { search, autoRecall };
}

module.exports = { createChatIndex, tokenize };
