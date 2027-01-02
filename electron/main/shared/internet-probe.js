'use strict';

// ═══════════════════════════════════════════════════════════════
//  Internet Probe — Non-blocking connectivity check across 3 endpoints
// ═══════════════════════════════════════════════════════════════

const PROBE_URLS = [
  'https://www.google.com/generate_204',
  'https://www.cloudflare.com/cdn-cgi/trace',
  'https://captive.apple.com/hotspot-detect.html',
];

const PROBE_TIMEOUT_MS = 4000;

async function probeUrl(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { connection: 'close' },
      signal: controller.signal,
    });
    try { await res.body?.cancel?.(); } catch {}
    if (res && typeof res.status === 'number' && res.status >= 200 && res.status < 500) {
      return true;
    }
    throw new Error(`HTTP ${res?.status || 'unknown'}`);
  } finally {
    clearTimeout(timer);
  }
}

async function probeInternet({
  urls = PROBE_URLS,
  timeoutMs = PROBE_TIMEOUT_MS,
} = {}) {
  const list = Array.isArray(urls) && urls.length ? urls : PROBE_URLS;
  const timeout = Math.max(500, Math.min(15000, Number(timeoutMs) || PROBE_TIMEOUT_MS));
  try {
    const ok = await Promise.any(list.map((u) => probeUrl(u, timeout)));
    return Boolean(ok);
  } catch {
    return false;
  }
}

module.exports = {
  probeInternet,
  PROBE_URLS,
  PROBE_TIMEOUT_MS,
};
