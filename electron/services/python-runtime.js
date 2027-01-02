// ═══════════════════════════════════════════════════════════════
//  Bundled Python — the one CPython every bundled venv runs on
//
//  Packaged app:  resources/python-runtime/python   (scripts/setup-python-runtime.js)
//  Dev machine:   <repo>/python-runtime/python
//
//  voice-runtime/ (Stonic Voice engine) and computer-runtime/ (computer-use
//  sidecar) are relocatable venvs built on it. A venv's pyvenv.cfg stores the
//  interpreter's folder (`home`) as an ABSOLUTE path — the build machine's —
//  so on first boot it is rewritten to wherever the app was installed, OR when
//  the install folder is read-only (e.g. Program Files), falls back cleanly to
//  launching bundled python with __PYVENV_LAUNCHER__.
// ═══════════════════════════════════════════════════════════════

'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const isWindows = process.platform === 'win32';
const _readonlyWarned = new Map();

/** python-runtime/ ka root (jis mein python/ hai), ya null. */
function findPythonRuntimeRoot() {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'python-runtime') : null,
    path.join(__dirname, '..', '..', 'resources', 'python-runtime'),
    path.join(__dirname, '..', '..', 'python-runtime'),
  ];
  for (const dir of candidates) {
    try {
      if (dir && fs.existsSync(path.join(dir, 'python'))) return dir;
    } catch { /* parha nahi gaya — agla */ }
  }
  return null;
}

/** Interpreter ka folder (`home`): Windows par python/ (python.exe wahin), Mac/Linux par python/bin. */
function pythonHomeDir() {
  const root = findPythonRuntimeRoot();
  if (!root) return null;
  return isWindows ? path.join(root, 'python') : path.join(root, 'python', 'bin');
}

function bundledPythonExe() {
  const home = pythonHomeDir();
  if (!home) return null;
  return path.join(home, isWindows ? 'python.exe' : 'python');
}

function sameResolvedPath(a, b) {
  if (!a || !b) return false;
  return isWindows
    ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
    : path.resolve(a) === path.resolve(b);
}

/**
 * Venv ka pyvenv.cfg `home` bundled Python par lagao.
 * @returns {'ok' | 'broken' | 'readonly'}
 */
function relocateVenvStatus(venvRoot, label) {
  const cfgPath = path.join(venvRoot, 'venv', 'pyvenv.cfg');
  const home = pythonHomeDir();
  if (!home) return 'broken';
  let cfg;
  try { cfg = fs.readFileSync(cfgPath, 'utf8'); } catch { return 'broken'; }
  const current = /^home\s*=\s*(.*)$/m.exec(cfg);
  if (current && sameResolvedPath(current[1].trim(), home)) return 'ok';
  try {
    const nextCfg = current
      ? cfg.replace(/^home\s*=\s*.*$/m, `home = ${home}`)
      : `home = ${home}\n${cfg}`;
    fs.writeFileSync(cfgPath, nextCfg, 'ascii');
    console.log(`[${label}] pyvenv.cfg home →`, home);
    return 'ok';
  } catch (err) {
    if (err && (err.code === 'EACCES' || err.code === 'EPERM' || err.code === 'EROFS')) {
      return 'readonly';
    }
    console.error(`[${label}] pyvenv.cfg likhi nahi ja saki:`, err.message);
    return 'readonly';
  }
}

/** Venv ka pyvenv.cfg `home` bundled Python par lagao. True = venv chal sakta hai. */
function relocateVenv(venvRoot, label) {
  return relocateVenvStatus(venvRoot, label) === 'ok';
}

/**
 * Venv se launch detail lo (`python`, `venvPython`, `env`, `problem`).
 * Agar install folder read-only ho aur bundled Python mojood ho to __PYVENV_LAUNCHER__ use karo.
 */
function venvLaunch(venvRoot, label) {
  const venvPython = path.join(venvRoot, 'venv', isWindows ? 'Scripts' : 'bin', isWindows ? 'python.exe' : 'python');
  const fail = (problem) => ({ venvPython, problem });
  if (!fs.existsSync(venvPython)) return fail(`${venvPython} nahi mili`);
  const exe = bundledPythonExe();
  if (!exe || !fs.existsSync(exe)) return fail('bundled Python (python-runtime) nahi mila');
  const key = path.resolve(venvRoot).toLowerCase();
  const cached = _readonlyWarned.get(key);
  if (cached) return { ...cached, env: { ...cached.env } };
  const status = relocateVenvStatus(venvRoot, label);
  if (status === 'ok') return { python: venvPython, venvPython };
  if (status === 'broken') return fail(`${path.join(venvRoot, 'venv', 'pyvenv.cfg')} nahi parhi ja saki`);
  if (!exe) return fail('pyvenv.cfg purani hai aur install folder likhne nahi deta');
  const out = { python: exe, env: { __PYVENV_LAUNCHER__: venvPython }, venvPython };
  console.warn(`[${label}] Install folder likhne nahi deta — venv bundled Python se seedha chal raha hai (__PYVENV_LAUNCHER__).`);
  _readonlyWarned.set(key, out);
  return { ...out, env: { ...out.env } };
}

function pythonSpawnEnv(baseEnv = {}, launch = null) {
  const env = { ...baseEnv };
  delete env.__PYVENV_LAUNCHER__;
  if (launch && launch.env) return { ...env, ...launch.env };
  return env;
}

function killProcessTree(pid, { sync = false } = {}) {
  if (!pid || !Number.isFinite(Number(pid))) return false;
  const target = String(Math.floor(Number(pid)));
  try {
    if (process.platform === 'win32') {
      const { execFileSync, execFile } = require('child_process');
      if (sync) {
        execFileSync('taskkill', ['/PID', target, '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } else {
        const child = spawn('taskkill', ['/PID', target, '/T', '/F'], { windowsHide: true, stdio: 'ignore', detached: true });
        if (typeof child.unref === 'function') child.unref();
      }
      return true;
    }
    process.kill(-Number(target), 'SIGKILL');
    return true;
  } catch {
    try {
      process.kill(Number(target), 'SIGKILL');
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = {
  findPythonRuntimeRoot,
  pythonHomeDir,
  relocateVenvStatus,
  relocateVenv,
  venvLaunch,
  pythonSpawnEnv,
  killProcessTree,
};
