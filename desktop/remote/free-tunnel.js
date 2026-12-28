'use strict';

const fs = require('fs');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');

function resolveCloudflaredBinary(preferred) {
  if (preferred && fs.existsSync(preferred)) return preferred;
  const candidates = [
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return preferred || 'cloudflared';
}

class FreeTunnelManager extends EventEmitter {
  constructor({ localPort = 8787, binary = 'cloudflared' } = {}) {
    super();
    this.localPort = localPort;
    this.binary = resolveCloudflaredBinary(binary);
    this.proc = null;
    this.publicUrl = null;
  }

  start() {
    if (this.proc) return Promise.resolve(this.publicUrl);
    return new Promise((resolve) => {
      let settled = false;
      const finish = (url) => {
        if (!settled) {
          settled = true;
          this.publicUrl = url;
          if (url) this.emit('url', url);
          resolve(url);
        }
      };
      try {
        this.proc = spawn(this.binary, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${this.localPort}`], {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch {
        finish(null);
        return;
      }
      const onData = (chunk) => {
        const match = String(chunk || '').match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
        if (match) {
          this.publicUrl = match[0];
          this.emit('url', match[0]);
          finish(match[0]);
        }
      };
      this.proc.stdout?.on('data', onData);
      this.proc.stderr?.on('data', onData);
      this.proc.on('error', () => { this.proc = null; finish(null); });
      this.proc.on('close', () => { this.proc = null; this.publicUrl = null; });
      const t = setTimeout(() => finish(null), 12_000);
      if (t.unref) t.unref();
    });
  }

  stop() {
    if (this.proc) {
      try { this.proc.kill(); } catch {}
      this.proc = null;
    }
    this.publicUrl = null;
  }
}

module.exports = { FreeTunnelManager };
