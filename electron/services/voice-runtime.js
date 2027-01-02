// ═══════════════════════════════════════════════════════════════
//  Stonic Voice (Beta) runtime — kaunsa Python, kahan ka engine
//
//  Engine (stonic-voice/server.py = Pipecat pipeline) ko ek Python chahiye jis
//  mein pipecat-ai aur us ke saathi installed hon.
//
//  Packaged app:  resources/voice-runtime/venv     (scripts/setup-voice-runtime.js)
//                 resources/stonic-voice/server.py
//  Dev machine:   wahi folder repo ke andar ho to wahi; warna Voice Lab ka venv
//                 (../voice-lab/.venv) — taake runtime banaye baghair test ho sake.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { venvLaunch } = require('./python-runtime');

const isWindows = process.platform === 'win32';
const REPO_ROOT = path.join(__dirname, '..', '..');

function firstExisting(list) {
  for (const p of list) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch { /* agla */ }
  }
  return null;
}

/** Bundled voice-runtime ka root (ya null). */
function findVoiceRuntimeRoot() {
  return firstExisting([
    process.resourcesPath ? path.join(process.resourcesPath, 'voice-runtime') : null,
    path.join(REPO_ROOT, 'resources', 'voice-runtime'),
    path.join(REPO_ROOT, 'voice-runtime'),
  ]);
}

/**
 * Dev fallback: Voice Lab ka venv.
 */
function labVenvCandidates() {
  const exe = isWindows ? path.join('.venv', 'Scripts', 'python.exe') : path.join('.venv', 'bin', 'python');
  return [
    path.join(REPO_ROOT, '..', 'voice-lab', exe),
    path.join(REPO_ROOT, 'voice-lab', exe),
  ];
}

/** Python launch config: { python, env, mode, venvPython, problem }. */
function resolveLaunch() {
  if (process.env.STONIC_VOICE_PYTHON && fs.existsSync(process.env.STONIC_VOICE_PYTHON)) {
    return {
      python: process.env.STONIC_VOICE_PYTHON,
      env: {},
      mode: 'override',
      venvPython: process.env.STONIC_VOICE_PYTHON,
      problem: null,
    };
  }
  const root = findVoiceRuntimeRoot();
  const bundled = root ? venvLaunch(root, 'Voice Runtime') : null;
  if (bundled && bundled.python) return { env: {}, mode: 'bundled', ...bundled };
  const problem = (bundled && bundled.problem) || 'voice-runtime folder nahi mila';
  // Packaged app mein lab ka venv kabhi nahi hota; ye sirf dev ke liye hai.
  if (process.resourcesPath && !process.defaultApp) {
    return { python: null, env: {}, mode: null, venvPython: null, problem };
  }
  const lab = firstExisting(labVenvCandidates());
  if (lab) {
    return { python: lab, env: {}, mode: 'lab', venvPython: lab, problem: null };
  }
  return { python: null, env: {}, mode: null, venvPython: null, problem };
}

/** Python jo engine chalayega, ya null. */
function resolvePython() {
  return resolveLaunch().python;
}

/** server.py — packaged mein resources ke andar, dev mein repo mein. */
function resolveServerScript() {
  return firstExisting([
    process.resourcesPath ? path.join(process.resourcesPath, 'stonic-voice', 'server.py') : null,
    path.join(REPO_ROOT, 'resources', 'stonic-voice', 'server.py'),
    path.join(REPO_ROOT, 'stonic-voice', 'server.py'),
  ]);
}

/** Screen overlay helper script (`overlay/overlay_hud.py`) — multi-monitor / screen HUD ke liye. */
function resolveOverlayScript() {
  return firstExisting([
    process.resourcesPath ? path.join(process.resourcesPath, 'stonic-voice', 'overlay', 'overlay_hud.py') : null,
    path.join(REPO_ROOT, 'resources', 'stonic-voice', 'overlay', 'overlay_hud.py'),
    path.join(REPO_ROOT, 'stonic-voice', 'overlay', 'overlay_hud.py'),
  ]);
}

/** Voice ID worker (`voice_worker.pyc` / `voice_worker.py`) jahan `models/speaker.onnx` saath ho. */
function resolveVoiceWorker() {
  const script = firstExisting([
    process.resourcesPath ? path.join(process.resourcesPath, 'stonic-voice', 'voice_worker.pyc') : null,
    process.resourcesPath ? path.join(process.resourcesPath, 'stonic-voice', 'voice_worker.py') : null,
    path.join(REPO_ROOT, 'resources', 'stonic-voice', 'voice_worker.py'),
    path.join(REPO_ROOT, 'stonic-voice', 'voice_worker.py'),
  ]);
  if (!script) return null;
  const model = path.join(path.dirname(script), 'models', 'speaker.onnx');
  return fs.existsSync(model) ? script : null;
}

/**
 * Installer ke saath aayi .pyc (build ke afterPack ka nishan `bytecode.json`).
 */
function readShippedBytecode(root) {
  if (!root) return null;
  let marker;
  try {
    marker = JSON.parse(fs.readFileSync(path.join(root, 'bytecode.json'), 'utf8'));
  } catch {
    return null;
  }
  if (!marker || marker.format !== 1 || marker.invalidation !== 'unchecked-hash' || !(Number(marker.compiled) > 0)) return null;
  let cfg;
  try {
    cfg = fs.readFileSync(path.join(root, 'venv', 'pyvenv.cfg'), 'utf8');
  } catch {
    return null;
  }
  const version = /^version(?:_info)?\s*=\s*(\d+)\.(\d+)/m.exec(cfg);
  if (!version || marker.cacheTag !== `cpython-${version[1]}${version[2]}`) return null;
  return { cacheTag: marker.cacheTag, compiled: Number(marker.compiled) };
}

/** `child` sach mein `parent` folder ke andar hai? */
function isInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Kya kya mila aur kya nahi — insaan ke parhne ke liye (console aur error ke paigham mein). */
function describeRuntime() {
  const launch = resolveLaunch();
  const python = launch.python;
  const server = resolveServerScript();
  const root = findVoiceRuntimeRoot();
  const missing = [];
  if (!python) {
    missing.push(
      `Python (voice-runtime): ${launch.problem || 'bundled venv nahi mila'}. `
      + 'Chalayein `npm run build:voice-runtime`, ya STONIC_VOICE_PYTHON set karein. '
      + `Dev mein ye bhi dekha gaya: ${labVenvCandidates().join(' | ')}`,
    );
  }
  if (!server) missing.push('server.py: stonic-voice/server.py nahi mili.');
  const bytecode = python && root && launch.venvPython && isInside(launch.venvPython, root)
    ? readShippedBytecode(root)
    : null;
  return {
    ok: missing.length === 0,
    python,
    env: launch.env,
    launchMode: launch.mode,
    server,
    root,
    bytecode,
    missing,
  };
}

module.exports = {
  resolveLaunch,
  resolvePython,
  resolveServerScript,
  resolveOverlayScript,
  resolveVoiceWorker,
  findVoiceRuntimeRoot,
  readShippedBytecode,
  describeRuntime,
};
