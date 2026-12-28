'use strict';

const path = require('path');

class WebRtcBridgeWindow {
  constructor({ BrowserWindow, ipcMain, loopbackPort = 0, loopbackToken = '' } = {}) {
    this.BrowserWindow = BrowserWindow;
    this.ipcMain = ipcMain;
    this.loopbackPort = loopbackPort;
    this.loopbackToken = loopbackToken;
    this.win = null;
  }

  ensureCreated() {
    if (this.win && !this.win.isDestroyed()) return this.win;
    if (!this.BrowserWindow) return null;
    this.win = new this.BrowserWindow({
      width: 1, height: 1, show: false, frame: false, skipTaskbar: true, transparent: true,
      webPreferences: {
        preload: path.join(__dirname, 'bridge-preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false,
      },
    });
    this.win.loadFile(path.join(__dirname, 'bridge.html'), {
      query: { port: String(this.loopbackPort || 0), token: String(this.loopbackToken || '') },
    });
    this.win.on('closed', () => { this.win = null; });
    return this.win;
  }

  sendToBridge(channel, payload) {
    const w = this.ensureCreated();
    if (!w || w.isDestroyed()) return false;
    w.webContents.send(channel, payload);
    return true;
  }

  destroy() {
    if (this.win && !this.win.isDestroyed()) { try { this.win.close(); } catch {} }
    this.win = null;
  }
}

module.exports = { WebRtcBridgeWindow };
