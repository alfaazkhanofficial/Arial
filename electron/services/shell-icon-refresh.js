'use strict';

// ═══════════════════════════════════════════════════════════════
//  Shell Icon Refresh — Windows explorer icon cache invalidation
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ICON_GENERATION = '2026-12-logo-v2';
const MARKER_FILE = 'shell-icons.json';

function ie4uinitPath(env = process.env) {
  const sysRoot = env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows';
  return path.join(sysRoot, 'System32', 'ie4uinit.exe');
}

function readMarker(markerPath, fsImpl = fs) {
  try {
    const raw = JSON.parse(fsImpl.readFileSync(markerPath, 'utf8'));
    return Boolean(raw && raw.generation === ICON_GENERATION);
  } catch {
    return false;
  }
}

function writeMarker(markerPath, ok, fsImpl = fs) {
  try {
    fsImpl.mkdirSync(path.dirname(markerPath), { recursive: true });
    fsImpl.writeFileSync(markerPath, JSON.stringify({
      generation: ICON_GENERATION,
      ok: Boolean(ok),
      at: new Date().toISOString(),
    }, null, 2), 'utf8');
  } catch {}
}

function refreshShellIcons({ fsImpl = fs, run = execFile, env = process.env } = {}) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve({ ok: true, skipped: true });
    }
    const exe = ie4uinitPath(env);
    const bin = fsImpl.existsSync(exe) ? exe : 'ie4uinit.exe';
    run(bin, ['-show'], { windowsHide: true, timeout: 15000 }, (err) => {
      resolve({ ok: !err, error: err ? err.message : null });
    });
  });
}

function refreshShellIconsOnce({
  app,
  userDataDir,
  isPackaged = true,
  delayMs = 20000,
  fsImpl = fs,
  run = execFile,
  env = process.env,
  logger = console,
} = {}) {
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: true, skipped: true, reason: 'non_win32' });
  }
  if (isPackaged === false) {
    return Promise.resolve({ ok: true, skipped: true, reason: 'dev' });
  }
  const baseDir = userDataDir || app?.getPath?.('userData') || '';
  if (!baseDir) {
    return refreshShellIcons({ fsImpl, run, env });
  }
  const markerPath = path.join(baseDir, MARKER_FILE);
  if (readMarker(markerPath, fsImpl)) {
    return Promise.resolve({ ok: true, skipped: true, reason: 'already_refreshed' });
  }

  const execute = async () => {
    const exe = ie4uinitPath(env);
    if (!fsImpl.existsSync(exe)) {
      logger.log?.('[Icons] ie4uinit.exe nahi mila; icons Windows khud taaza karega.');
      writeMarker(markerPath, false, fsImpl);
      return { ok: false, missing: true };
    }
    const res = await refreshShellIcons({ fsImpl, run, env });
    if (res.ok) {
      logger.log?.('[Icons] Windows icons taaza kiye (naya logo).');
    } else {
      logger.warn?.('[Icons] Windows icon refresh nakaam:', res.error);
    }
    writeMarker(markerPath, res.ok, fsImpl);
    return res;
  };

  if (delayMs > 0) {
    return new Promise((resolve) => {
      const t = setTimeout(() => { void execute().then(resolve); }, delayMs);
      t.unref?.();
    });
  }
  return execute();
}

module.exports = {
  refreshShellIcons,
  refreshShellIconsOnce,
  ie4uinitPath,
  ICON_GENERATION,
  MARKER_FILE,
};
