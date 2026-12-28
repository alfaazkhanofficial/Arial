'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');

function openSqlite(dbPath) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    return new BetterSqlite3(dbPath);
  } catch {
    const { DatabaseSync } = require('node:sqlite');
    return new DatabaseSync(dbPath);
  }
}

const MAX_WS_BYTES = 8 * 1024 * 1024;
const MAX_PLAIN_SIGNAL_BYTES = 64 * 1024;
const MAX_PAIR_ATTEMPTS = 5;

const FREE_STUN_SERVERS = Object.freeze([
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
]);

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return Buffer.from(pad, 'base64');
}

function sha256Base64Url(input) {
  return toBase64Url(crypto.createHash('sha256').update(input).digest());
}

function verifyEcdsa(spkiB64Url, payloadStr, sigB64Url) {
  try {
    const keyObj = crypto.createPublicKey({ key: fromBase64Url(spkiB64Url), format: 'der', type: 'spki' });
    const verifier = crypto.createVerify('SHA256');
    verifier.update(String(payloadStr));
    verifier.end();
    return verifier.verify({ key: keyObj, dsaEncoding: 'ieee-p1363' }, fromBase64Url(sigB64Url));
  } catch {
    return false;
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
};

const HOLOGRAM_MAP = {
  'waves.mp4': 'light-female-1.mp4',
  'bob.mp4': 'light-female-bob-1.mp4',
  'silk.mp4': 'light-female-silk-1.mp4',
};

class FreeRelayServer {
  constructor({ port = 8787, host = '127.0.0.1', dbPath = ':memory:', pwaDistDir = '' } = {}) {
    this.port = port;
    this.host = host;
    this.pwaDistDir = pwaDistDir ? path.resolve(pwaDistDir) : '';
    if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = openSqlite(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS pc_identity (pc_id TEXT PRIMARY KEY, public_key TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS devices (device_id TEXT PRIMARY KEY, pc_id TEXT NOT NULL, public_key TEXT NOT NULL, name TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, last_seen INTEGER NOT NULL);
    `);
    this.sockets = new Map();
    this.usedNonces = new Map();
    this.pairWindows = new Map();
    this.pairResults = new Map();
    this.server = null;
    this.wss = null;
    this.actualPort = null;
  }

  _send(ws, obj) {
    try {
      if (ws.readyState === 1) ws.send(JSON.stringify(obj));
    } catch {}
  }

  _readBody(req, limit = 64 * 1024) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      req.on('data', (c) => {
        total += c.length;
        if (total > limit) {
          reject(new Error('too_large'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
        } catch {
          resolve({});
        }
      });
      req.on('error', reject);
    });
  }

  start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer(async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          return res.end();
        }

        const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
        if (req.method === 'GET' && url.pathname === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: true, mode: 'free', stun: FREE_STUN_SERVERS }));
        }

        if (req.method === 'POST' && url.pathname === '/v1/turn') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: true, iceServers: FREE_STUN_SERVERS, ttl: 3600, freeMode: true }));
        }

        const holoMatch = url.pathname.match(/^\/hologram\/(waves\.mp4|bob\.mp4|silk\.mp4)$/);
        if (req.method === 'GET' && holoMatch) {
          const filename = HOLOGRAM_MAP[holoMatch[1]];
          const candidates = [
            path.resolve(__dirname, '..', '..', 'videos', filename),
            path.resolve(__dirname, '..', '..', 'dist', 'videos', filename),
            path.resolve(__dirname, '..', '..', 'resources', 'videos', filename),
          ];
          const vidPath = candidates.find((p) => fs.existsSync(p));
          if (vidPath) {
            const stat = fs.statSync(vidPath);
            res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': stat.size, 'Cache-Control': 'public, max-age=86400' });
            return fs.createReadStream(vidPath).pipe(res);
          }
        }

        const pairStatusMatch = url.pathname.match(/^\/v1\/pair\/([^/]+)\/status$/);
        if (req.method === 'GET' && pairStatusMatch) {
          const pcId = decodeURIComponent(pairStatusMatch[1]);
          const deviceId = url.searchParams.get('deviceId') || '';
          const result = this.pairResults.get(`${pcId}:${deviceId}`);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          if (!result) return res.end(JSON.stringify({ ok: true, pending: true }));
          return res.end(JSON.stringify({ ok: true, pending: false, ...result }));
        }

        const pairMatch = url.pathname.match(/^\/v1\/pair\/([^/]+)$/);
        if (req.method === 'POST' && pairMatch) {
          const pcId = decodeURIComponent(pairMatch[1]);
          const win = this.pairWindows.get(pcId);
          if (!win || Date.now() > win.expiresAt) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ ok: false, error: 'pairing_window_closed' }));
          }
          if (win.attempts >= MAX_PAIR_ATTEMPTS) {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ ok: false, error: 'pairing_rate_limited' }));
          }
          win.attempts += 1;
          const body = await this._readBody(req).catch(() => ({}));
          if (!body.deviceId || !body.publicKey || !body.hmac) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ ok: false, error: 'invalid_pair_request' }));
          }
          if (sha256Base64Url(body.publicKey).slice(0, 22) !== body.deviceId) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ ok: false, error: 'device_id_mismatch' }));
          }
          let sentToPc = false;
          for (const [ws, meta] of this.sockets.entries()) {
            if (meta.authenticated && meta.role === 'pc' && meta.pcId === pcId) {
              this._send(ws, { type: 'pair.request', pcId, deviceId: body.deviceId, publicKey: body.publicKey, name: String(body.name || 'Phone').slice(0, 64), hmac: body.hmac });
              sentToPc = true;
            }
          }
          res.writeHead(sentToPc ? 202 : 503, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify(sentToPc ? { ok: true, pending: true } : { ok: false, error: 'pc_offline' }));
        }

        if (req.method === 'GET' && this.pwaDistDir && fs.existsSync(this.pwaDistDir)) {
          const reqPath = url.pathname === '/' || url.pathname === '/pair' ? 'index.html' : url.pathname.replace(/^\/+/, '');
          const candidate = path.resolve(this.pwaDistDir, reqPath);
          const filePath = candidate.startsWith(this.pwaDistDir + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
            ? candidate
            : path.join(this.pwaDistDir, 'index.html');
          if (fs.existsSync(filePath)) {
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            return fs.createReadStream(filePath).pipe(res);
          }
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'not_found' }));
      });

      this.wss = new WebSocketServer({ server: this.server, maxPayload: MAX_WS_BYTES });
      this.wss.on('connection', (ws, req) => {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        const m = url.pathname.match(/^\/v1\/pc\/([^/]+)\/ws$/);
        if (!m) {
          ws.close(4000, 'invalid_route');
          return;
        }
        const pcId = decodeURIComponent(m[1]);
        const role = url.searchParams.get('role') === 'pc' ? 'pc' : 'phone';
        const deviceId = role === 'pc' ? 'pc' : String(url.searchParams.get('deviceId') || '');
        const nonce = toBase64Url(crypto.randomBytes(24));
        const meta = { pcId, role, deviceId, authenticated: false, nonce, nonceExp: Date.now() + 60_000 };
        this.sockets.set(ws, meta);
        this._send(ws, { type: 'auth.challenge', nonce, expiresAt: meta.nonceExp });

        ws.on('message', (raw) => this._onWsMessage(ws, meta, raw));
        ws.on('close', () => {
          this.sockets.delete(ws);
          if (meta.authenticated) this._broadcastPresence(meta.pcId, meta.role, false, meta.deviceId);
        });
      });

      this.server.once('error', reject);
      this.server.listen(this.port, this.host, () => {
        this.actualPort = this.server.address().port;
        resolve({ port: this.actualPort, url: `http://${this.host}:${this.actualPort}` });
      });
    });
  }

  _onWsMessage(ws, meta, raw) {
    let msg;
    const rawBytes = Buffer.byteLength(String(raw || ''), 'utf8');
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (msg?.type !== 'relay.ctrl' && msg?.type !== 'relay.file_chunk' && rawBytes > MAX_PLAIN_SIGNAL_BYTES) {
      this._send(ws, { type: 'error', code: 'too_large', message: 'Signaling frame exceeds 64 KB.' });
      return;
    }

    if (!meta.authenticated) {
      if (msg.type !== 'auth.response' || !msg.nonce || msg.nonce !== meta.nonce || Date.now() > meta.nonceExp || this.usedNonces.has(msg.nonce)) {
        this._send(ws, { type: 'error', code: 'invalid_nonce', message: 'Expired or replayed nonce.' });
        ws.close(4001, 'invalid_nonce');
        return;
      }
      this.usedNonces.set(msg.nonce, meta.nonceExp);
      let pubKey = null;
      if (meta.role === 'pc') {
        const row = this.db.prepare('SELECT public_key FROM pc_identity WHERE pc_id = ?').get(meta.pcId);
        pubKey = row?.public_key || msg.publicKey || null;
        if (pubKey && !row) this.db.prepare('INSERT INTO pc_identity (pc_id, public_key) VALUES (?, ?)').run(meta.pcId, pubKey);
      } else {
        const dev = this.db.prepare('SELECT public_key, revoked FROM devices WHERE device_id = ? AND pc_id = ?').get(meta.deviceId, meta.pcId);
        if (!dev || dev.revoked) {
          this._send(ws, { type: 'device.revoked', deviceId: meta.deviceId });
          ws.close(4003, 'device_revoked');
          return;
        }
        pubKey = dev.public_key;
      }
      if (!pubKey || !verifyEcdsa(pubKey, `${meta.role}:${meta.deviceId}:${msg.nonce}`, msg.signature)) {
        this._send(ws, { type: 'error', code: 'bad_signature', message: 'Signature verification failed.' });
        ws.close(4001, 'bad_signature');
        return;
      }
      meta.authenticated = true;
      if (meta.role === 'phone') {
        let pcOnline = false;
        for (const [, other] of this.sockets.entries()) {
          if (other.authenticated && other.pcId === meta.pcId && other.role === 'pc') { pcOnline = true; break; }
        }
        this._send(ws, { type: 'presence', online: pcOnline, role: 'pc', deviceId: 'pc' });
      } else {
        this._send(ws, { type: 'presence', online: true, role: 'pc', deviceId: 'pc' });
      }
      this._broadcastPresence(meta.pcId, meta.role, true, meta.deviceId);
      return;
    }

    if (meta.role === 'pc') {
      if (msg.type === 'pair.open') {
        if (msg.pcPublicKey) {
          this.db.prepare('INSERT INTO pc_identity (pc_id, public_key) VALUES (?, ?) ON CONFLICT(pc_id) DO UPDATE SET public_key = excluded.public_key').run(meta.pcId, msg.pcPublicKey);
        }
        this.pairWindows.set(meta.pcId, { expiresAt: Date.now() + Math.min(Number(msg.ttlMs || 120_000), 300_000), attempts: 0 });
        return;
      }
      if (msg.type === 'pair.result' && msg.deviceId) {
        const pcRow = this.db.prepare('SELECT public_key FROM pc_identity WHERE pc_id = ?').get(meta.pcId);
        this.pairResults.set(`${meta.pcId}:${msg.deviceId}`, {
          approved: Boolean(msg.approved),
          pcPublicKey: pcRow?.public_key || '',
          pcName: msg.pcName || 'ARIAL — Windows',
          ts: Date.now(),
        });
        if (msg.approved && msg.publicKey) {
          this.db.prepare(
            'INSERT INTO devices (device_id, pc_id, public_key, name, revoked, last_seen) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(device_id) DO UPDATE SET public_key = excluded.public_key, name = excluded.name, revoked = 0, last_seen = excluded.last_seen'
          ).run(msg.deviceId, meta.pcId, msg.publicKey, String(msg.name || 'Phone').slice(0, 64), Date.now());
        }
        return;
      }
      if (msg.type === 'device.revoke' && msg.deviceId) {
        this.db.prepare('UPDATE devices SET revoked = 1 WHERE device_id = ? AND pc_id = ?').run(msg.deviceId, meta.pcId);
        for (const [otherWs, otherMeta] of this.sockets.entries()) {
          if (otherMeta.pcId === meta.pcId && otherMeta.deviceId === msg.deviceId) {
            this._send(otherWs, { type: 'device.revoked', deviceId: msg.deviceId });
            try { otherWs.close(4003, 'device_revoked'); } catch {}
          }
        }
        return;
      }
    }

    const targetRole = meta.role === 'pc' ? 'phone' : 'pc';
    for (const [otherWs, otherMeta] of this.sockets.entries()) {
      if (otherWs !== ws && otherMeta.authenticated && otherMeta.pcId === meta.pcId && otherMeta.role === targetRole) {
        if (msg.targetDeviceId && otherMeta.deviceId !== msg.targetDeviceId) continue;
        this._send(otherWs, { ...msg, fromDeviceId: meta.deviceId });
      }
    }
  }

  _broadcastPresence(pcId, role, online, deviceId) {
    const targetRole = role === 'pc' ? 'phone' : 'pc';
    for (const [ws, meta] of this.sockets.entries()) {
      if (meta.authenticated && meta.pcId === pcId && meta.role === targetRole) {
        this._send(ws, { type: 'presence', role, deviceId, online });
      }
    }
  }

  stop() {
    try { this.wss?.close(); } catch {}
    try { this.server?.close(); } catch {}
    try { this.db?.close(); } catch {}
  }
}

module.exports = { FreeRelayServer, FREE_STUN_SERVERS };
