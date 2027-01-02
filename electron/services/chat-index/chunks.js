'use strict';

// ═══════════════════════════════════════════════════════════════
//  Chat transcript chunker — splits transcripts into ~800-char exchanges
// ═══════════════════════════════════════════════════════════════

const crypto = require('crypto');

const MAX_CHARS = 800;
const GAP_MS = 20 * 60 * 1000; // 1,200,000 ms (20 minutes between exchanges)

const LINE_RE = /^\[([^\]]{1,40})\] (User|Assistant): (.*)$/;
const STAMP_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;
const BOUNDARY_RE = /^--- Conversation started /;

function timeOf(stamp) {
  const m = STAMP_RE.exec(String(stamp || '').trim());
  if (!m) return 0;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  const t = dt.getTime();
  return Number.isFinite(t) ? t : 0;
}

function parseLine(line) {
  const m = LINE_RE.exec(String(line || ''));
  if (!m || !m[3]) return null;
  return {
    stamp: m[1],
    at: timeOf(m[1]),
    role: m[2] === 'User' ? 'user' : 'assistant',
    text: m[3],
  };
}

function sha32(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 32);
}

function chunksOf(content) {
  const out = [];
  let exchange = [];

  const pushGroup = (items) => {
    if (!items.length) return;
    const text = items.map((x) => x.text).join('\n');
    out.push({
      stamp: items[0].stamp,
      at: items[0].at,
      text,
      hash: sha32(text),
    });
  };

  const flushExchange = () => {
    if (!exchange.length) return;
    let bucket = [];
    let chars = 0;
    for (const item of exchange) {
      if (bucket.length > 0 && chars + item.text.length > MAX_CHARS) {
        pushGroup(bucket);
        // Repeat the last turn item across boundary only if single bucket overflowed cleanly
        bucket = [bucket[bucket.length - 1]];
        chars = bucket[0].text.length;
      }
      bucket.push(item);
      chars += item.text.length;
    }
    if (bucket.length > 0) pushGroup(bucket);
    exchange = [];
  };

  let prev = null;
  for (const rawLine of String(content || '').split('\n')) {
    if (BOUNDARY_RE.test(rawLine)) {
      flushExchange();
      prev = null;
      continue;
    }
    const cur = parseLine(rawLine);
    if (!cur) {
      if (prev && exchange.length && rawLine.trim()) {
        exchange[exchange.length - 1].text += ` ${rawLine.trim()}`;
      }
      continue;
    }
    const gapExceeded = Boolean(prev && cur.at > 0 && prev.at > 0 && cur.at - prev.at > GAP_MS);
    const newTurn = Boolean(prev && cur.role === 'user' && prev.role === 'assistant');
    if (gapExceeded || newTurn) {
      flushExchange();
    }
    exchange.push({
      stamp: cur.stamp,
      at: cur.at,
      text: `${cur.role === 'user' ? 'User' : 'AI'}: ${cur.text}`,
    });
    prev = cur;
  }

  flushExchange();
  return out;
}

module.exports = {
  chunksOf,
  parseLine,
  timeOf,
  MAX_CHARS,
  GAP_MS,
};
