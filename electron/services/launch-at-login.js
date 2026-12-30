'use strict';

const fs = require('fs');
const path = require('path');

function createLaunchAtLoginService({ app, userDataDir, isPackaged = false } = {}) {
  const devFile = path.join(userDataDir, 'launch-at-login.dev.json');
  let launchReason = process.argv.includes('--startup') || process.argv.includes('--stonic-quiet-launch') ? 'startup' : 'user';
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
      const settings = app.getLoginItemSettings({ args: ['--startup'] });
      const enabled = Boolean(settings.openAtLogin);
      const willLaunch = settings.executableWillLaunchAtLogin !== undefined ? Boolean(settings.executableWillLaunchAtLogin) : enabled;
      return {
        supported: true,
        enabled,
        blockedBySystem: enabled && !willLaunch,
        registered: enabled,
        willLaunch,
      };
    } catch {
      return { supported: true, enabled: false, blockedBySystem: false, registered: false, willLaunch: false };
    }
  }

  function setEnabled(enabled) {
    const next = Boolean(enabled);
    if (!isPackaged || !app || typeof app.setLoginItemSettings !== 'function') {
      writeDev(next);
      return { ok: true, state: getState() };
    }
    try {
      app.setLoginItemSettings({
        openAtLogin: next,
        path: process.execPath,
        args: ['--startup'],
      });
      return { ok: true, state: getState() };
    } catch (err) {
      return { ok: false, code: 'system', error: err?.message || 'set_login_failed', state: getState() };
    }
  }

  function getLaunchInfo() {
    const argv = Array.isArray(process.argv) ? process.argv : [];
    const quiet = argv.includes('--stonic-quiet-launch') || argv.includes('--arial-quiet-launch') || argv.includes('--startup');
    return { reason: launchReason, usedStartup, quiet };
  }

  function markStartupUsed() {
    usedStartup = true;
    return { ok: true, usedStartup };
  }

  return { getState, setEnabled, getLaunchInfo, markStartupUsed };
}

module.exports = { createLaunchAtLoginService };
