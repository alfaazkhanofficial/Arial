'use strict';

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { createVisualMemoryService } = require('../../services/visual-memory');

let _service = null;

function getService() {
  if (!_service) {
    _service = createVisualMemoryService({
      userDataDir: app.getPath('userData'),
      openExternalPath: (target) => shell.openPath(target),
      broadcast: (channel, payload) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) win.webContents.send(channel, payload);
        }
      },
    });
  }
  return _service;
}

function registerVisualMemoryHandlers({ getVisualMemoryService } = {}) {
  const resolveService = () => (typeof getVisualMemoryService === 'function' && getVisualMemoryService()) || getService();
  const handle = (channel, fn) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, fn);
  };

  handle('visual-memory:status', async () => resolveService().status());
  handle('visual-memory:photos', async (_ev, args = {}) => resolveService().listPhotos(args));
  handle('visual-memory:thumb', async (_ev, args = {}) => resolveService().thumbnail(args));
  handle('visual-memory:open', async (_ev, args = {}) => resolveService().openPhoto(args));
  handle('visual-memory:save', async (_ev, args = {}) => resolveService().savePhoto(args));
  handle('visual-memory:update', async (_ev, args = {}) => resolveService().updatePhoto(args));
  handle('visual-memory:forget', async (_ev, args = {}) => resolveService().forgetPhoto(args));
  handle('visual-memory:face-status', async () => resolveService().faceStatus());
  handle('visual-memory:face-enroll', async (_ev, args = {}) => resolveService().faceEnroll(args));
  handle('visual-memory:face-identify', async (_ev, args = {}) => resolveService().identify(args));
  handle('visual-memory:face-rename', async (_ev, args = {}) => resolveService().faceRename(args));
  handle('visual-memory:face-forget', async (_ev, args = {}) => resolveService().faceForget(args));
  handle('visual-memory:face-photo', async (_ev, args = {}) => resolveService().facePhoto(args));
}

module.exports = { registerVisualMemoryHandlers };
