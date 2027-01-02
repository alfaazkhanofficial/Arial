'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { createVoiceIdService } = require('../../services/voice-id');

let _service = null;

function str(value, limit) {
  return typeof value === 'string' ? value.slice(0, limit) : undefined;
}

function bool(value) {
  return typeof value === 'boolean' ? value : undefined;
}

function person(raw = {}) {
  return {
    id: str(raw.id, 40),
    name: str(raw.name, 200),
    relation: str(raw.relation, 200),
    canWork: bool(raw.canWork),
    canKnow: bool(raw.canKnow),
  };
}

function pcmOf(raw) {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (Buffer.isBuffer(raw)) return raw;
  return null;
}

function resolveProfileName(userDataDir) {
  try {
    const fs = require('fs');
    const p = path.join(userDataDir, 'user_profile.json');
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      const n = String(data?.name || '').trim();
      if (n) return n;
    }
  } catch {}
  return '';
}

function getFallbackService() {
  if (!_service) {
    const userDataDir = app.getPath('userData');
    _service = createVoiceIdService({
      userDataDir,
      getOwnerName: () => resolveProfileName(userDataDir),
      onChange: () => {
        try {
          const { getVoiceBetaManager } = require('./index');
          const mgr = getVoiceBetaManager();
          if (mgr && typeof mgr.pushPeople === 'function') {
            return mgr.pushPeople();
          }
        } catch {}
        return undefined;
      },
      broadcast: (channel, payload) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) win.webContents.send(channel, payload);
        }
      },
    });
  }
  return _service;
}

function registerVoiceIdHandlers({ getVoiceIdService, getMainWindow } = {}) {
  const resolveService = () => (typeof getVoiceIdService === 'function' && getVoiceIdService()) || getFallbackService();
  try {
    const { getVoiceBetaManager } = require('./index');
    const mgr = getVoiceBetaManager();
    if (mgr && typeof mgr.setVoices === 'function' && !mgr.voices) mgr.setVoices(resolveService());
  } catch {}

  const handle = (fn) => async (ev, rawArg) => {
    const service = resolveService();
    if (!service) return { ok: false, reason: 'not_initialised' };
    if (typeof getMainWindow === 'function') {
      const win = getMainWindow();
      if (!win || win.isDestroyed() || ev.sender !== win.webContents) {
        return { ok: false, reason: 'forbidden' };
      }
    }
    try {
      const arg = rawArg && typeof rawArg === 'object' ? rawArg : {};
      return await fn(service, arg);
    } catch (err) {
      return { ok: false, reason: 'error', text: String(err?.code || 'error').slice(0, 60) };
    }
  };

  const bind = (channel, fn) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, handle(fn));
  };

  bind('voice-id:status', (svc) => svc.status());
  bind('voice-id:support', (svc) => svc.support());
  bind('voice-id:set', (svc, arg) => svc.set({ on: bool(arg.on), unknown: str(arg.unknown, 20), seen: bool(arg.seen) }));
  bind('voice-id:change', (svc, arg) => svc.change(person(arg).id, person(arg)));
  bind('voice-id:forget', (svc, arg) => svc.forget(str(arg.id, 40)));
  bind('voice-id:prepare', (svc) => svc.prepare());
  bind('voice-id:begin', (svc, arg) => svc.begin({
    ...person(arg),
    secs: Number(arg.secs) > 0 ? Number(arg.secs) : undefined,
    trial: Boolean(arg.trial),
  }));
  bind('voice-id:audio', (svc, arg) => svc.audio(str(arg.lesson, 40), pcmOf(arg.pcm), Number(arg.rate) || 16000));
  bind('voice-id:cancel', (svc, arg) => svc.cancel(str(arg.lesson, 40)));
}

module.exports = {
  registerVoiceIdHandlers,
  pcmOf,
  getVoiceIdService: getFallbackService,
};
