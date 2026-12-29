'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const { createAiLanguageService } = require('../../services/ai-language');
const { createLaunchAtLoginService } = require('../../services/launch-at-login');

let _langService = null;
let _startupService = null;

function registerLanguageAndStartupHandlers() {
  if (!_langService) {
    _langService = createAiLanguageService({
      userDataDir: app.getPath('userData'),
      broadcast: (channel, payload) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) win.webContents.send(channel, payload);
        }
      },
    });
  }
  if (!_startupService) {
    _startupService = createLaunchAtLoginService({
      app,
      userDataDir: app.getPath('userData'),
      isPackaged: app.isPackaged,
    });
  }

  const handle = (channel, fn) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, fn);
  };

  handle('language:get-state', async () => _langService.getState());
  handle('language:set', async (_ev, { code } = {}) => _langService.setLanguage(code));

  handle('startup:get-state', async () => _startupService.getState());
  handle('startup:set-enabled', async (_ev, { enabled } = {}) => _startupService.setEnabled(enabled));
  handle('startup:get-launch', async () => _startupService.getLaunchInfo());
  handle('startup:used', async () => _startupService.markStartupUsed());
}

module.exports = { registerLanguageAndStartupHandlers };
