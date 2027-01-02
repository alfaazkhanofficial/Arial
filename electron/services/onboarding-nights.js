'use strict';

// ═══════════════════════════════════════════════════════════════
//  Onboarding Nights — Windows sleep/wake & boot activity story via wevtutil.exe
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const NIGHT_KINDS = Object.freeze(['night', 'early', 'long', 'steady', 'new']);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_SPAN_GAP_MS = 18 * HOUR;
const MIN_GAP_MS = 30 * MINUTE;
const WAKE_TIMER = 5;

const PROVIDERS = {
  'Microsoft-Windows-Kernel-Power': { on: [107, 507], off: [42, 41, 109] },
  'Microsoft-Windows-Kernel-General': { on: [12], off: [13] },
  'Microsoft-Windows-Kernel-Boot': { on: [27], off: [] },
  'Microsoft-Windows-Power-Troubleshooter': { on: [1], off: [] },
  EventLog: { on: [6005], off: [6006, 6008] },
};

const BOOT_EVENTS = new Set([
  'Microsoft-Windows-Kernel-General:12',
  'EventLog:6005',
  'Microsoft-Windows-Kernel-Boot:27',
]);

function wevtutilPath(env = process.env) {
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows';
  return path.join(root, 'System32', 'wevtutil.exe');
}

function query(days = 30) {
  const spanMs = Math.round(Math.max(1, Number(days) || 30) * DAY);
  const provExprs = Object.entries(PROVIDERS).map(([prov, cfg]) => {
    const ids = [...cfg.on, ...cfg.off];
    const idExpr = ids.map((id) => `EventID=${id}`).join(' or ');
    return `(Provider[@Name='${prov}'] and (${idExpr}))`;
  });
  return `*[System[(${provExprs.join(' or ')}) and TimeCreated[timediff(@SystemTime) <= ${spanMs}]]]`;
}

function parseEvents(xmlText) {
  const events = [];
  const raw = String(xmlText || '');
  const evRe = /<Event[\s>][\s\S]*?<\/Event>/g;
  const provRe = /<Provider\s[^>]*?Name=['"]([^'"]+)['"]/;
  const idRe = /<EventID[^>]*>(\d+)<\/EventID>/;
  const timeRe = /<TimeCreated\s[^>]*?SystemTime=['"]([^'"]+)['"]/;
  const recRe = /<EventRecordID>(\d+)<\/EventRecordID>/;
  const wakeRe = /<Data Name=['"]WakeSourceType['"]>(\d+)<\/Data>/;

  for (const m of raw.matchAll(evRe)) {
    const block = m[0];
    const pm = provRe.exec(block);
    const im = idRe.exec(block);
    const tm = timeRe.exec(block);
    if (!pm || !im || !tm) continue;

    const provider = pm[1];
    const eventId = Number(im[1]);
    const at = Date.parse(tm[1]);
    if (!Number.isFinite(at) || at <= 0) continue;

    const cfg = PROVIDERS[provider];
    if (!cfg) continue;
    const isOn = cfg.on.includes(eventId);
    const isOff = cfg.off.includes(eventId);
    if (!isOn && !isOff) continue;

    const rm = recRe.exec(block);
    const wm = wakeRe.exec(block);
    events.push({
      provider,
      eventId,
      at,
      on: isOn,
      boot: BOOT_EVENTS.has(`${provider}:${eventId}`),
      timer: Boolean(wm && Number(wm[1]) === WAKE_TIMER),
      record: rm ? Number(rm[1]) : 0,
    });
  }

  events.sort((a, b) => a.at - b.at || a.record - b.record);
  return events;
}

function awakeSpans(events = [], nowMs = Date.now()) {
  const spans = [];
  let cur = null;

  const closeAt = (endTs) => {
    if (!cur) return;
    const to = Math.max(cur.from, Math.min(endTs, cur.from + MAX_SPAN_GAP_MS));
    if (to - cur.from >= MINUTE) {
      spans.push({ from: cur.from, to, timer: Boolean(cur.timer), boot: Boolean(cur.boot) });
    }
    cur = null;
  };

  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev.on) {
      if (cur) closeAt(ev.at);
      continue;
    }
    if (!cur) {
      cur = { from: ev.at, timer: ev.timer, boot: ev.boot };
    } else if (ev.at - cur.from >= MAX_SPAN_GAP_MS * 2) {
      closeAt(cur.from + MAX_SPAN_GAP_MS);
      cur = { from: ev.at, timer: ev.timer, boot: ev.boot };
    } else if (ev.boot) {
      closeAt(ev.at);
      cur = { from: ev.at, timer: ev.timer, boot: ev.boot };
    } else {
      cur.timer = cur.timer || ev.timer;
    }
  }
  if (cur) closeAt(nowMs);

  // Merge spans separated by very short (<30m) micro-sleeps when non-timer
  const merged = [];
  for (const sp of spans) {
    const prev = merged[merged.length - 1];
    if (prev && sp.from - prev.to < MIN_GAP_MS && !sp.timer) {
      prev.to = Math.max(prev.to, sp.to);
    } else {
      merged.push({ ...sp });
    }
  }
  return merged;
}

function overlapMinutes(from, to, winFrom, winTo) {
  const a = Math.max(from, winFrom);
  const b = Math.min(to, winTo);
  return b > a ? (b - a) / MINUTE : 0;
}

function buildDays(spans = [], days = 30, nowMs = Date.now()) {
  const list = [];
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);

  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * DAY);
    const dayStart = d.getTime();
    const dayEnd = dayStart + DAY;
    const pad = (n) => String(n).padStart(2, '0');
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    let totalMin = 0;
    let nightMin = 0;
    let earlyMin = 0;
    let longSpanMin = 0;

    for (const sp of spans) {
      if (sp.timer) continue;
      const ov = overlapMinutes(sp.from, sp.to, dayStart, dayEnd);
      if (ov <= 0) continue;
      totalMin += ov;
      if (ov > longSpanMin) longSpanMin = ov;
      nightMin += overlapMinutes(sp.from, sp.to, dayStart, dayStart + 5 * HOUR);
      nightMin += overlapMinutes(sp.from, sp.to, dayStart + 22 * HOUR, dayEnd);
      earlyMin += overlapMinutes(sp.from, sp.to, dayStart + 5 * HOUR, dayStart + 7 * HOUR);
    }

    list.push({
      date,
      totalMin: Math.round(totalMin),
      nightMin: Math.round(nightMin),
      earlyMin: Math.round(earlyMin),
      longSpanMin: Math.round(longSpanMin),
    });
  }

  const activeDays = list.filter((x) => x.totalMin >= 30);
  const nightDays = list.filter((x) => x.nightMin >= 45);
  const earlyDays = list.filter((x) => x.earlyMin >= 35);
  const longDays = list.filter((x) => x.longSpanMin >= 480);

  let peakDay = null;
  for (const d of list) {
    if (!peakDay || d.totalMin > peakDay.totalMin) peakDay = d;
  }

  let kind = 'new';
  if (nightDays.length >= 4) kind = 'night';
  else if (earlyDays.length >= 5) kind = 'early';
  else if (longDays.length >= 4) kind = 'long';
  else if (activeDays.length >= 8) kind = 'steady';

  return {
    kind,
    total: activeDays.length,
    count: nightDays.length,
    peak: peakDay && peakDay.totalMin >= 60 ? { type: 'rest', minutes: peakDay.totalMin } : { type: 'rest' },
    peakAt: peakDay ? peakDay.date : null,
    days: list,
  };
}

function tellStory(summary) {
  if (!summary || summary.kind === 'new') {
    return {
      kind: 'new',
      headline: 'Every rhythm starts on day one.',
      line: 'Your machine is clean and ready — let us build a late-night memory together.',
    };
  }
  if (summary.kind === 'night') {
    return {
      kind: 'night',
      headline: `${summary.count} late nights on the glow.`,
      line: 'After midnight, when the house goes quiet, this screen stayed awake with you.',
    };
  }
  if (summary.kind === 'early') {
    return {
      kind: 'early',
      headline: 'First light before the city wakes.',
      line: 'You start before sunrise when the hours still belong only to you.',
    };
  }
  if (summary.kind === 'long') {
    return {
      kind: 'long',
      headline: 'Deep marathon focus sessions.',
      line: 'Once you lock into a thread, hours disappear cleanly behind you.',
    };
  }
  return {
    kind: 'steady',
    headline: `${summary.total} steady days at your desk.`,
    line: 'A reliable cadence — day after day, keeping things moving forward.',
  };
}

function toOrder(summary) {
  const story = tellStory(summary);
  return {
    kind: story.kind,
    total: Number(summary?.total || 0),
    count: Number(summary?.count || 0),
    peak: summary?.peak || { type: 'rest' },
    peakAt: summary?.peakAt || null,
    headline: story.headline,
    line: story.line,
  };
}

function toLights(summary) {
  const days = Array.isArray(summary?.days) ? summary.days : [];
  if (!days.length) return [];
  const maxMin = Math.max(60, ...days.map((d) => Number(d.totalMin || 0)));
  return days.map((d) => ({
    date: d.date,
    intensity: Number(Math.min(1, Math.max(0.08, (d.totalMin || 0) / maxMin)).toFixed(2)),
    night: d.nightMin >= 45,
  }));
}

function readNights({ days = 30, execFileImpl = execFile, nowMs = Date.now(), logger = console } = {}) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve({ ok: true, skipped: true, ...buildDays([], days, nowMs) });
    }
    const exe = wevtutilPath();
    const args = ['qe', 'System', `/q:${query(days)}`, '/c:8000', '/f:xml', '/rd:true'];
    execFileImpl(exe, args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 6000,
      maxBuffer: 25_165_824,
    }, (err, stdout) => {
      if (err) {
        logger.warn?.('[Nights] record nahi parha gaya:', err.message);
        return resolve({ ok: false, error: err.message, ...buildDays([], days, nowMs) });
      }
      try {
        const events = parseEvents(stdout);
        const spans = awakeSpans(events, nowMs);
        const summary = buildDays(spans, days, nowMs);
        resolve({ ok: true, eventCount: events.length, ...summary });
      } catch (parseErr) {
        logger.warn?.('[Nights] record poora nahi mila:', parseErr?.message || parseErr);
        resolve({ ok: false, error: 'parse_failed', ...buildDays([], days, nowMs) });
      }
    });
  });
}

function sampleNights(kind = 'night', days = 30, nowMs = Date.now()) {
  const k = NIGHT_KINDS.includes(kind) ? kind : 'night';
  const list = [];
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * DAY);
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const isHit = (i % 3 === 0);
    list.push({
      date,
      totalMin: k === 'long' && isHit ? 510 : (isHit ? 240 : 90),
      nightMin: k === 'night' && isHit ? 110 : 15,
      earlyMin: k === 'early' && isHit ? 75 : 0,
      longSpanMin: k === 'long' && isHit ? 500 : 120,
    });
  }
  return {
    ok: true,
    kind: k,
    total: 14,
    count: k === 'night' ? 9 : 4,
    peak: { type: 'rest', minutes: 510 },
    peakAt: list[Math.max(0, list.length - 4)]?.date || null,
    days: list,
  };
}

function createOnboardingNights({ userDataDir } = {}) {
  const nightsFile = path.join(userDataDir, 'onboarding_nights.json');

  function getState() {
    try {
      if (!fs.existsSync(nightsFile)) return { nightsCompleted: 0, lastNightAt: null };
      return JSON.parse(fs.readFileSync(nightsFile, 'utf8'));
    } catch {
      return { nightsCompleted: 0, lastNightAt: null };
    }
  }

  function recordNight() {
    const cur = getState();
    const next = {
      nightsCompleted: (Number(cur.nightsCompleted) || 0) + 1,
      lastNightAt: new Date().toISOString(),
    };
    fs.mkdirSync(path.dirname(nightsFile), { recursive: true });
    fs.writeFileSync(nightsFile, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  return {
    getState,
    recordNight,
    readNights,
    sampleNights,
    parseEvents,
    awakeSpans,
    buildDays,
    tellStory,
    toOrder,
    toLights,
    query,
    NIGHT_KINDS,
  };
}

module.exports = {
  createOnboardingNights,
  readNights,
  sampleNights,
  parseEvents,
  awakeSpans,
  buildDays,
  tellStory,
  toOrder,
  toLights,
  query,
  NIGHT_KINDS,
};
