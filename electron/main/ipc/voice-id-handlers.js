'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { createVoiceIdService } = require('../../services/voice-id');

let _service = null;

function resolveProfileName(userDataDir) {
  try {
    const fs = require('fs');
    const p = path.join(userDataDir, 'user_profile.json');
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      const n = String(data?.name || '').trim();
      if (n && n.toLowerCase() !== 'rajpoot') return n;
    }
  } catch {}
  return '';
}

function getService() {
  if (!_service) {
    const userDataDir = app.getPath('userData');
    _service = createVoiceIdService({
      userDataDir,
      getOwnerName: () => resolveProfileName(userDataDir),
      onChange: () => {
        try {
          const { getVoiceBetaManager } = require('./index');
          const mgr = getVoiceBetaManager();
          if (mgr && typeof mgr.onVoicesChanged === 'function') {
            mgr.onVoicesChanged();
          }
        } catch {}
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

function registerVoiceIdHandlers({ getVoiceIdService } = {}) {
  const resolveService = () => (typeof getVoiceIdService === 'function' && getVoiceIdService()) || getService();
  try {
    const { getVoiceBetaManager } = require('./index');
    const mgr = getVoiceBetaManager();
    if (mgr && typeof mgr.setVoices === 'function') mgr.setVoices(resolveService());
  } catch {}
  const handle = (channel, fn) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, fn);
  };

  handle('voice-id:status', async () => resolveService().status());
  handle('voice-id:support', async () => resolveService().support());
  handle('voice-id:prepare', async () => resolveService().prepare());
  handle('voice-id:begin', async (_ev, args = {}) => resolveService().begin(args));
  handle('voice-id:audio', async (_ev, args = {}) => resolveService().audio(args));
  handle('voice-id:set', async (_ev, args = {}) => resolveService().set(args));
  handle('voice-id:change', async (_ev, args = {}) => resolveService().change(args));
  handle('voice-id:forget', async (_ev, args = {}) => resolveService().forget(args));
  handle('voice-id:cancel', async (_ev, args = {}) => resolveService().cancel(args));
}

module.exports = { registerVoiceIdHandlers, getVoiceIdService: getService };
