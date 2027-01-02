'use strict';

// ═══════════════════════════════════════════════════════════════
//  Launch At Login — Windows startup registration + calm quiet launch
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const os = require('os');
const path = require('path');

const QUIET_LAUNCH_ARG = '--stonic-quiet-launch';
const ARIAL_QUIET_ARG = '--arial-quiet-launch';
const RENDERER_QUIET_ARG = '--stonic-startup';

const QUIET_DEFAULTS = Object.freeze({
  freshBootUptimeS: 240,
  minFreshMs: 8000,
  minLateMs: 1500,
  maxFreshMs: 90000,
  maxLateMs: 20000,
  sampleMs: 1500,
  calmBusy: 0.5,
  calmSamples: 2,
});

function isQuietLaunch(argv = process.argv) {
  const list = Array.isArray(argv) ? argv : [];
  return list.includes(QUIET_LAUNCH_ARG) || list.includes(ARIAL_QUIET_ARG) || list.includes('--startup');
}

function readCpuTotals(osImpl = os) {
  const cpus = osImpl.cpus?.() || [];
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu?.times || {};
    idle += Number(t.idle) || 0;
    total += (Number(t.user) || 0) + (Number(t.nice) || 0) + (Number(t.sys) || 0) + (Number(t.irq) || 0) + (Number(t.idle) || 0);
  }
  return { idle, total };
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, ms));
  });
}

async function waitForQuietMoment({
  osImpl = os,
  isOnline = null,
  freshBootUptimeS = QUIET_DEFAULTS.freshBootUptimeS,
  minFreshMs = QUIET_DEFAULTS.minFreshMs,
  minLateMs = QUIET_DEFAULTS.minLateMs,
  maxFreshMs = QUIET_DEFAULTS.maxFreshMs,
  maxLateMs = QUIET_DEFAULTS.maxLateMs,
  sampleMs = QUIET_DEFAULTS.sampleMs,
  calmBusy = QUIET_DEFAULTS.calmBusy,
  calmSamples = QUIET_DEFAULTS.calmSamples,
} = {}) {
  const start = Date.now();
  const uptimeS = Number(osImpl.uptime?.() ?? 999);
  const fresh = uptimeS < freshBootUptimeS;
  const minMs = fresh ? minFreshMs : minLateMs;
  const maxMs = fresh ? maxFreshMs : maxLateMs;

  if (minMs > 0) await sleep(minMs);

  let consecutiveCalm = 0;
  let prev = readCpuTotals(osImpl);
  while (Date.now() - start < maxMs) {
    await sleep(sampleMs);
    const cur = readCpuTotals(osImpl);
    const dTotal = cur.total - prev.total;
    const dIdle = cur.idle - prev.idle;
    prev = cur;
    const busy = dTotal > 0 ? Math.max(0, Math.min(1, 1 - dIdle / dTotal)) : 0;
    const onlineOk = typeof isOnline === 'function' ? Boolean(await isOnline()) : true;

    if (busy <= calmBusy && onlineOk) {
      consecutiveCalm += 1;
      if (consecutiveCalm >= calmSamples) {
        return { reason: 'calm', waitedMs: Date.now() - start, uptimeS, calm: true };
      }
    } else {
      consecutiveCalm = 0;
    }
  }

  return { reason: 'max-wait', waitedMs: Date.now() - start, uptimeS, calm: false };
}

function createLaunchAtLoginService({ app, userDataDir, isPackaged = false, logger = console } = {}) {
  const devFile = path.join(userDataDir, 'launch-at-login.dev.json');
  const launchReason = isQuietLaunch() ? 'startup' : 'user';
  let usedStartup = false;

  function readDev() {
    try {
      if (!fs.existsSync(devFile)) return { enabled: false };
      const parsed = JSON.parse(fs.readFileSync(devFile, 'utf8'));
      return { enabled: Boolean(parsed?.enabled) };
    } catch {
      return { enabled: false };
    }
  }

  function writeDev(enabled) {
    fs.mkdirSync(path.dirname(devFile), { recursive: true });
    fs.writeFileSync(devFile, JSON.stringify({ enabled: Boolean(enabled), updatedAt: new Date().toISOString() }, null, 2), 'utf8');
  }

  function getState() {
    const supported = process.platform === 'win32' || process.platform === 'darwin';
    if (!supported) {
      return { supported: false, enabled: false, blockedBySystem: false, registered: false, willLaunch: false };
    }
    if (!isPackaged || !app || typeof app.getLoginItemSettings !== 'function') {
      const dev = readDev();
      return { supported: true, enabled: dev.enabled, blockedBySystem: false, registered: dev.enabled, willLaunch: dev.enabled, dev: true, devMode: true };
    }
    try {
      const settings = app.getLoginItemSettings({ args: [QUIET_LAUNCH_ARG] });
      const fallback = app.getLoginItemSettings({ args: ['--startup'] });
      const enabled = Boolean(settings.openAtLogin || fallback.openAtLogin);
      const willLaunch = settings.executableWillLaunchAtLogin !== undefined
        ? Boolean(settings.executableWillLaunchAtLogin)
        : enabled;
      return {
        supported: true,
        enabled,
        blockedBySystem: enabled && !willLaunch,
        registered: enabled,
        willLaunch,
      };
    } catch (err) {
      logger.warn?.('[Startup] Windows startup entry parhi nahi ja saki:', err?.message || err);
      return { supported: true, enabled: false, blockedBySystem: false, registered: false, willLaunch: false };
    }
  }

  function setEnabled(enabled) {
    const next = Boolean(enabled);
    if (!isPackaged || !app || typeof app.setLoginItemSettings !== 'function') {
      try {
        writeDev(next);
        logger.log?.(`[Startup] (dev) Start with Windows ${next ? 'ON' : 'OFF'}`);
        return { ok: true, state: getState() };
      } catch (err) {
        logger.warn?.('[Startup] (dev) pasand save nahi hui:', err?.message || err);
        return { ok: false, code: 'io', error: err?.message, state: getState() };
      }
    }
    try {
      app.setLoginItemSettings({
        openAtLogin: next,
        path: process.execPath,
        args: [QUIET_LAUNCH_ARG],
      });
      return { ok: true, state: getState() };
    } catch (err) {
      logger.warn?.('[Startup] Windows startup entry nahi likhi:', err?.message || err);
      return { ok: false, code: 'system', error: err?.message || 'set_login_failed', state: getState() };
    }
  }

  function getLaunchInfo() {
    return { reason: launchReason, usedStartup, quiet: isQuietLaunch() };
  }

  function markStartupUsed() {
    usedStartup = true;
    return { ok: true, usedStartup };
  }

  return {
    getState,
    setEnabled,
    getLaunchInfo,
    markStartupUsed,
    isQuietLaunch,
    waitForQuietMoment,
  };
}

module.exports = {
  createLaunchAtLoginService,
  isQuietLaunch,
  waitForQuietMoment,
  QUIET_LAUNCH_ARG,
  ARIAL_QUIET_ARG,
  RENDERER_QUIET_ARG,
  QUIET_DEFAULTS,
};
