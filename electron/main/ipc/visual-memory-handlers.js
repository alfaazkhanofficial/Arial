'use strict';

const { app, BrowserWindow, ipcMain, nativeImage, shell } = require('electron');
const { createVisualMemoryService } = require('../../services/visual-memory');

let _service = null;

function getService({ getFileMemoryService } = {}) {
  if (!_service) {
    let fileMemory = null;
    try {
      const fmSvc = typeof getFileMemoryService === 'function' ? getFileMemoryService() : null;
      fileMemory = fmSvc?.store || fmSvc?._store || null;
    } catch {}
    _service = createVisualMemoryService({
      userDataDir: app.getPath('userData'),
      fileMemory,
      nativeImage,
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

function registerVisualMemoryHandlers({ getVisualMemoryService, getFileMemoryService } = {}) {
  const resolveService = () => (typeof getVisualMemoryService === 'function' && getVisualMemoryService()) || getService({ getFileMemoryService });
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
