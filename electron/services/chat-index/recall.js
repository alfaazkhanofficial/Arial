'use strict';

// ═══════════════════════════════════════════════════════════════
//  Chat Recall — Free FTS5 BM25 search + optional embedding boost
// ═══════════════════════════════════════════════════════════════

const { queryTokens } = require('../memory/normalize');

const DEFAULT_TEXTS = {
  maxLen: 500,
  chunkOverlap: 0,
};

const DEFAULT_POLICY = {
  texts: DEFAULT_TEXTS,
  batch: 16,
  search: { limit: 8, wordBonus: 0.03 },
  auto: {
    enabled: true,
    minScore: 0.15,
    minLead: 0,
    minWords: 2,
    max: 3,
    minAgeMinutes: 0,
    waitMs: 400,
  },
};

function clampNumber(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanPolicy(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const s = src.search && typeof src.search === 'object' ? src.search : {};
  const a = src.auto && typeof src.auto === 'object' ? src.auto : {};
  return {
    texts: { ...DEFAULT_TEXTS },
    batch: Math.floor(clampNumber(src.batch, 1, 64, DEFAULT_POLICY.batch)),
    search: {
      limit: Math.floor(clampNumber(s.limit, 1, 20, DEFAULT_POLICY.search.limit)),
      wordBonus: clampNumber(s.wordBonus, 0, 1, DEFAULT_POLICY.search.wordBonus),
    },
    auto: {
      enabled: a.enabled === undefined ? DEFAULT_POLICY.auto.enabled : Boolean(a.enabled),
      minScore: clampNumber(a.minScore, 0, 1, DEFAULT_POLICY.auto.minScore),
      minLead: clampNumber(a.minLead, 0, 1, DEFAULT_POLICY.auto.minLead),
      minWords: Math.floor(clampNumber(a.minWords, 0, 99, DEFAULT_POLICY.auto.minWords)),
      max: Math.floor(clampNumber(a.max, 1, 3, DEFAULT_POLICY.auto.max)),
      minAgeMinutes: Math.floor(clampNumber(a.minAgeMinutes, 0, 1000000, DEFAULT_POLICY.auto.minAgeMinutes)),
      waitMs: Math.floor(clampNumber(a.waitMs, 0, 5000, DEFAULT_POLICY.auto.waitMs)),
    },
  };
}

function whenOf(at, tsNow = Date.now()) {
  const n = Number(at);
  if (!Number.isFinite(n) || n <= 0) return 'unknown time';
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return 'unknown time';
  const pad2 = (x) => String(x).padStart(2, '0');
  const diffMin = Math.round((tsNow - n) / 60000);
  const absStamp = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (diffMin >= 60 * 24) {
    const days = Math.round(diffMin / (60 * 24));
    return `${absStamp} (${days}d ago)`;
  }
  return absStamp;
}

function joinChunks(chunks = []) {
  const list = Array.isArray(chunks) ? chunks.filter((c) => c && typeof c.text === 'string' && c.text.trim()) : [];
  if (!list.length) return '';
  const merged = list[0].text.split(/\r?\n/);
  for (let i = 1; i < list.length; i += 1) {
    const nextLines = list[i].text.split(/\r?\n/);
    const maxOverlap = Math.min(merged.length, nextLines.length);
    let overlap = 0;
    for (let k = maxOverlap; k >= 1; k -= 1) {
      let match = true;
      for (let j = 0; j < k; j += 1) {
        if (merged[merged.length - k + j] !== nextLines[j]) {
          match = false;
          break;
        }
      }
      if (match) {
        overlap = k;
        break;
      }
    }
    merged.push(...nextLines.slice(overlap));
  }
  return merged.join('\n').trim();
}

function expandHits(rawHits, { index, before = 1, after = 1 } = {}) {
  const seenIds = new Set();
  const expanded = [];
  for (const hit of rawHits) {
    if (!hit || seenIds.has(hit.id)) continue;
    const neighbors = typeof index.around === 'function' ? index.around(hit.id, { before, after }) : [];
    const spanRows = neighbors.length ? neighbors : [hit];
    for (const row of spanRows) {
      seenIds.add(row.id);
    }
    const snippet = joinChunks(spanRows) || hit.text || '';
    expanded.push({
      ...hit,
      snippet,
      spanIds: spanRows.map((r) => r.id),
    });
  }
  return expanded;
}

function formatBlock(hit, { chatName, now = Date.now() } = {}) {
  const labelChat = typeof chatName === 'function' ? chatName(hit.chatId) : '';
  const when = whenOf(hit.at, now);
  const head = labelChat ? `[${when} · ${labelChat}]` : `[${when}]`;
  return `${head}\n${hit.snippet || hit.text || ''}`;
}

async function withTimeout(promise, timeoutMs) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ ok: false, code: 'timeout' }), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function createRecall({
  index,
  embedFn = null,
  policy: initialPolicy,
  chatName = null,
  now = Date.now,
  logger = console,
} = {}) {
  if (!index) throw new Error('createRecall: index is required');
  let policy = cleanPolicy(initialPolicy);
  let backfilling = false;
  let backfillTimer = null;

  function getPolicy() {
    return policy;
  }

  function setPolicy(next) {
    policy = cleanPolicy(next);
    return policy;
  }

  function makeRecentFilter(recentChatId, recentMinutes) {
    const mins = Number(recentMinutes);
    const cutoff = recentChatId && Number.isFinite(mins) && mins > 0 ? now() - mins * 60000 : Infinity;
    return (h) => !(recentChatId && h.chatId === recentChatId && Number(h.at) >= cutoff);
  }

  async function search(query, {
    chatId,
    limit,
    recentChatId,
    recentMinutes = 30,
  } = {}) {
    const q = String(query || '').trim();
    if (!q) return { ok: true, via: 'empty', hits: [] };

    const cap = Math.floor(clampNumber(limit, 1, 20, policy.search.limit));
    const keepHit = makeRecentFilter(recentChatId, recentMinutes);

    if (typeof embedFn === 'function') {
      try {
        const emb = await embedFn([q], 'query');
        if (emb && emb.ok && Array.isArray(emb.vectors) && emb.vectors[0]) {
          const sem = index.searchMeaning(emb.vectors[0], emb.model, {
            limit: Math.min(50, 2 * cap + 2),
            chatId,
            query: q,
            wordBonus: policy.search.wordBonus,
          });
          if (sem.ok) {
            const semHits = sem.hits.filter(keepHit);
            if (semHits.length > 0) {
              const expanded = expandHits(semHits.slice(0, cap), { index });
              const vs = index.vectorStats(emb.model);
              if (vs.ok && vs.left > 0 && expanded.length < cap) {
                const covered = new Set(expanded.flatMap((h) => h.spanIds || [h.id]));
                const wordRes = index.searchWords(q, { chatId, limit: cap });
                if (wordRes.ok) {
                  const extra = wordRes.hits.filter((h) => keepHit(h) && !covered.has(h.id));
                  expanded.push(...expandHits(extra, { index }));
                }
              }
              return { ok: true, via: 'meaning', hits: expanded.slice(0, cap) };
            }
          }
        }
      } catch (err) {
        logger.warn('[Recall] meaning search failed, falling back to FTS5 words:', err?.message || err);
      }
    }

    const wordRes = index.searchWords(q, { chatId, limit: cap + 4 });
    const filtered = (wordRes.hits || []).filter(keepHit);
    const expanded = expandHits(filtered, { index }).slice(0, cap);
    return {
      ok: Boolean(wordRes.ok),
      ...(wordRes.ok ? {} : { code: wordRes.code }),
      via: 'words',
      hits: expanded,
    };
  }

  async function autoRecall(query, {
    chatId,
    exclude,
    minAgeMinutes,
    timeoutMs,
  } = {}) {
    if (!policy.auto.enabled) {
      return { off: true, hits: [], note: '', blocks: [] };
    }

    const q = String(query || '').trim();
    const tokens = queryTokens(q);
    if (!q || tokens.length < policy.auto.minWords) {
      return { off: false, hits: [], note: '', blocks: [] };
    }

    const excl = exclude instanceof Set ? exclude : new Set();
    const ageMin = Number.isFinite(Number(minAgeMinutes)) ? Math.max(0, Number(minAgeMinutes)) : policy.auto.minAgeMinutes;
    const before = ageMin > 0 ? now() - ageMin * 60000 : undefined;
    const autoCfg = policy.auto;
    const wait = Math.min(autoCfg.waitMs, clampNumber(timeoutMs, 100, 5000, autoCfg.waitMs));

    if (typeof embedFn === 'function') {
      try {
        const emb = await withTimeout(embedFn([q], 'query'), wait);
        if (emb && emb.ok && Array.isArray(emb.vectors) && emb.vectors[0]) {
          const sem = index.searchMeaning(emb.vectors[0], emb.model, {
            limit: autoCfg.max + 4,
            chatId,
            before,
            query: q,
            wordBonus: policy.search.wordBonus,
          });
          if (sem.ok && sem.hits.length) {
            const top = sem.hits[0];
            const second = sem.hits[1];
            const lead = second ? top.cos - second.cos : top.cos;
            if (top.cos >= autoCfg.minScore && lead >= autoCfg.minLead) {
              const filtered = sem.hits.filter((h) => h.cos >= autoCfg.minScore && !excl.has(h.id)).slice(0, autoCfg.max);
              if (filtered.length && filtered[0].id === top.id) {
                const expanded = expandHits(filtered, { index });
                const tsNow = now();
                const blocks = expanded.map((h) => formatBlock(h, { chatName, now: tsNow }));
                return {
                  ok: true,
                  off: false,
                  via: 'meaning',
                  hits: expanded,
                  blocks,
                  note: blocks.join('\n\n'),
                  cos: top.cos,
                  lead,
                };
              }
            }
          }
          return { off: false, hits: [], note: '', blocks: [] };
        }
      } catch (err) {
        logger.warn('[Recall] semantic auto-recall fallback to words:', err?.message || err);
      }
    }

    const wordRes = index.searchWords(q, {
      chatId,
      limit: autoCfg.max + 6,
      before,
    });
    const candidates = (wordRes.hits || []).filter((h) => !excl.has(h.id) && h.words >= 0.4).slice(0, autoCfg.max);
    if (!candidates.length) {
      return { off: false, hits: [], note: '', blocks: [] };
    }
    const expanded = expandHits(candidates, { index });
    const tsNow = now();
    const blocks = expanded.map((h) => formatBlock(h, { chatName, now: tsNow }));
    return {
      ok: true,
      off: false,
      via: 'words',
      hits: expanded,
      blocks,
      note: blocks.join('\n\n'),
    };
  }

  async function backfill() {
    if (typeof embedFn !== 'function' || backfilling) {
      return { ok: true, skipped: true, embedded: 0 };
    }
    backfilling = true;
    let totalSaved = 0;
    try {
      const modelHint = index.knownModel() || '';
      const batch = index.pending(modelHint, { limit: policy.batch, now: now() });
      if (!batch.length) return { ok: true, embedded: 0 };
      const res = await embedFn(batch.map((b) => b.text), 'document');
      if (!res || !res.ok || !Array.isArray(res.vectors)) {
        return { ok: false, code: res?.code || 'unavailable', embedded: totalSaved };
      }
      const items = batch.map((b, i) => ({ id: b.id, vec: res.vectors[i] })).filter((x) => x.vec);
      const saved = index.setVectors(items, res.model);
      totalSaved += saved.saved || 0;
      const vs = index.vectorStats(res.model);
      if (vs.ok && vs.left > 0) {
        scheduleBackfill(1500);
      }
      return { ok: true, embedded: totalSaved };
    } catch (err) {
      logger.warn('[Recall] vectors ka kaam ruka:', err?.message || err);
      return { ok: false, embedded: totalSaved };
    } finally {
      backfilling = false;
    }
  }

  function scheduleBackfill(delayMs = 5000) {
    if (typeof embedFn !== 'function') return;
    if (backfillTimer) clearTimeout(backfillTimer);
    backfillTimer = setTimeout(() => {
      backfillTimer = null;
      void backfill();
    }, Math.max(250, delayMs));
    backfillTimer.unref?.();
  }

  function shutdown() {
    if (backfillTimer) {
      clearTimeout(backfillTimer);
      backfillTimer = null;
    }
  }

  return {
    getPolicy,
    setPolicy,
    search,
    autoRecall,
    backfill,
    scheduleBackfill,
    shutdown,
  };
}

module.exports = {
  createRecall,
  joinChunks,
  cleanPolicy,
  whenOf,
  expandHits,
  DEFAULT_POLICY,
  DEFAULT_TEXTS,
};
