'use strict';

const path = require('path');
const readline = require('readline');

const READY_TIMEOUT_MS = 45_000;
const IDLE_MS = 45_000;
const MAX_CHUNK_BYTES = 288_000;

function voiceWorkerLaunch({ userDataDir, baseEnv }) {
  const { resolveVoiceWorker, describeRuntime } = require('../voice-runtime');
  const { engineLaunch } = require('../voice-beta-manager');
  const server = resolveVoiceWorker();
  const runtime = describeRuntime();
  if (!server || !runtime || !runtime.python) return null;
  const launch = engineLaunch({
    server,
    runtime,
    userDataDir,
    baseEnv,
    parentPid: process.pid,
  });
  for (const key of Object.keys(launch.env)) {
    if (key.startsWith('STONIC_VOICE_')) delete launch.env[key];
  }
  return {
    python: runtime.python,
    args: launch.args,
    env: launch.env,
    cwd: userDataDir,
  };
}

class VoiceWorker {
  constructor({
    launch,
    onEvent,
    spawnProcess,
    kill,
    log = () => {},
    readyTimeoutMs = READY_TIMEOUT_MS,
    idleMs = IDLE_MS,
  }) {
    this._launch = launch;
    this._onEvent = onEvent;
    this._spawn = spawnProcess || require('child_process').spawn;
    this._kill = kill || ((pid) => require('../python-runtime').killProcessTree(pid));
    this._log = log;
    this._readyTimeoutMs = readyTimeoutMs;
    this._idleMs = idleMs;
    this._child = null;
    this._ready = null;
    this._idle = null;
  }

  get running() {
    return Boolean(this._child);
  }

  ready() {
    this._touch();
    if (this._child && this._ready) return this._ready;
    this._ready = new Promise((resolve) => {
      let launch = null;
      try {
        launch = this._launch();
      } catch {
        launch = null;
      }
      if (!launch) {
        this._ready = null;
        resolve({ ok: false, reason: 'unavailable' });
        return;
      }
      let child;
      try {
        child = this._spawn(launch.python, launch.args, {
          cwd: launch.cwd || path.dirname(launch.args[launch.args.length - 1]),
          env: launch.env,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (err) {
        this._log('warn', `[Voices] helper na chala: ${err?.code || 'error'}`);
        this._ready = null;
        resolve({ ok: false, reason: 'unavailable' });
        return;
      }
      this._child = child;
      let settled = false;
      const finish = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (!res.ok) this._drop(child);
        resolve(res);
      };
      const timeout = setTimeout(() => {
        this._log('warn', `[Voices] helper ${Math.round(this._readyTimeoutMs / 1000)} s mein tayyar nahi hua`);
        finish({ ok: false, reason: 'unavailable' });
      }, this._readyTimeoutMs);

      readline.createInterface({ input: child.stdout }).on('line', (line) => {
        if (child !== this._child) return;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          return;
        }
        if (msg.event === 'ready') {
          finish({ ok: true });
          return;
        }
        if (msg.event === 'fatal') {
          this._log('warn', `[Voices] helper: ${String(msg.detail || '').slice(0, 200)}`);
          finish({ ok: false, reason: 'unavailable' });
          return;
        }
        this._touch();
        this._onEvent(msg);
      });

      readline.createInterface({ input: child.stderr }).on('line', (line) => {
        if (line.trim()) this._log('warn', `[Voices/py] ${line.slice(0, 300)}`);
      });

      child.stdin.on('error', () => {});
      const onClose = (why) => {
        const wasCurrent = child === this._child;
        if (wasCurrent) {
          this._child = null;
          this._ready = null;
          this._clearIdle();
        }
        if (!settled) {
          this._log('warn', `[Voices] helper uthte hi band: ${why}`);
          finish({ ok: false, reason: 'unavailable' });
        } else if (wasCurrent) {
          this._onEvent({ event: 'gone' });
        }
      };
      child.on('error', (err) => onClose(err?.code || 'error'));
      child.on('exit', (code, signal) => onClose(`exit ${code ?? signal}`));
    });
    return this._ready;
  }

  _order(obj) {
    const stdin = this._child?.stdin;
    if (!stdin || stdin.destroyed || !stdin.writable) return false;
    this._touch();
    stdin.write(`${JSON.stringify(obj)}\n`);
    return true;
  }

  teach(id, secs) {
    return this._order({ do: 'teach', id, ...(secs ? { secs } : null) });
  }

  audio(pcm, rate) {
    if (!pcm || pcm.byteLength === 0 || pcm.byteLength > MAX_CHUNK_BYTES) return false;
    return this._order({
      do: 'audio',
      pcm: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64'),
      rate,
    });
  }

  embed(id, pcm, rate) {
    if (!pcm || pcm.byteLength === 0 || pcm.byteLength > MAX_CHUNK_BYTES * 8) return false;
    return this._order({
      do: 'embed',
      id,
      pcm: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64'),
      rate,
    });
  }

  cancel() {
    return this._order({ do: 'cancel' });
  }

  _clearIdle() {
    if (this._idle) clearTimeout(this._idle);
    this._idle = null;
  }

  _touch() {
    this._clearIdle();
    this._idle = setTimeout(() => this.stop(), this._idleMs);
    if (typeof this._idle.unref === 'function') this._idle.unref();
  }

  _drop(child) {
    if (child !== this._child) return;
    this._child = null;
    this._ready = null;
    this._clearIdle();
    if (child.pid) {
      try { this._kill(child.pid); } catch {}
    }
  }

  stop() {
    this._clearIdle();
    const child = this._child;
    if (child) this._drop(child);
  }
}

module.exports = { VoiceWorker, voiceWorkerLaunch, MAX_CHUNK_BYTES };
