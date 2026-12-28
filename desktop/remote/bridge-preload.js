'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_SEND = new Set(['remote-bridge:signal-out', 'remote-bridge:ctrl-in', 'remote-bridge:file-chunk', 'remote-bridge:call-state']);
const ALLOWED_RECV = new Set(['remote-bridge:signal-in', 'remote-bridge:ctrl-out', 'remote-bridge:ice-servers', 'remote-bridge:call-control']);

contextBridge.exposeInMainWorld('arialBridge', {
  send(channel, payload) { if (ALLOWED_SEND.has(channel)) ipcRenderer.send(channel, payload); },
  on(channel, fn) {
    if (!ALLOWED_RECV.has(channel)) return () => {};
    const wrapped = (_event, data) => fn(data);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  },
});
