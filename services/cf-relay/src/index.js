import { DurableObject } from 'cloudflare:workers';

const FREE_STUN_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
];

const MAX_PAIR_ATTEMPTS = 5;
const MAX_PLAIN_SIGNAL_BYTES = 64 * 1024;
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function toBase64Url(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function sha256Base64Url(input) {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toBase64Url(digest);
}

async function verifyEcdsa(spkiB64Url, payloadStr, sigB64Url) {
  try {
    const key = await crypto.subtle.importKey(
      'spki',
      fromBase64Url(spkiB64Url),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      fromBase64Url(sigB64Url),
      new TextEncoder().encode(String(payloadStr))
    );
  } catch {
    return false;
  }
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

export class PcRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS pc_identity (pc_id TEXT PRIMARY KEY, public_key TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS devices (
        device_id TEXT PRIMARY KEY,
        pc_id TEXT NOT NULL,
        public_key TEXT NOT NULL,
        name TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        last_seen INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pair_state (
        pc_id TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS pair_results (
        pair_key TEXT PRIMARY KEY,
        approved INTEGER NOT NULL,
        pc_public_key TEXT NOT NULL,
        pc_name TEXT NOT NULL,
        ts INTEGER NOT NULL
      );
    `);
    this.usedNonces = new Map();
  }

  _send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {}
  }

  _broadcastPresence(pcId, role, online, deviceId) {
    const targetRole = role === 'pc' ? 'phone' : 'pc';
    for (const sock of this.ctx.getWebSockets()) {
      const meta = sock.deserializeAttachment();
      if (meta && meta.authenticated && meta.pcId === pcId && meta.role === targetRole) {
        this._send(sock, { type: 'presence', role, deviceId, online });
      }
    }
  }

  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);

    const statusMatch = url.pathname.match(/^\/v1\/pair\/([^/]+)\/status$/);
    if (request.method === 'GET' && statusMatch) {
      const pcId = decodeURIComponent(statusMatch[1]);
      const deviceId = url.searchParams.get('deviceId') || '';
      const rows = this.sql
        .exec('SELECT approved, pc_public_key, pc_name, ts FROM pair_results WHERE pair_key = ?', `${pcId}:${deviceId}`)
        .toArray();
      if (!rows.length) return jsonResponse({ ok: true, pending: true });
      const r = rows[0];
      return jsonResponse({
        ok: true,
        pending: false,
        approved: Boolean(r.approved),
        pcPublicKey: r.pc_public_key,
        pcName: r.pc_name,
        ts: r.ts,
      });
    }

    const pairMatch = url.pathname.match(/^\/v1\/pair\/([^/]+)$/);
    if (request.method === 'POST' && pairMatch) {
      const pcId = decodeURIComponent(pairMatch[1]);
      const wins = this.sql.exec('SELECT expires_at, attempts FROM pair_state WHERE pc_id = ?', pcId).toArray();
      const win = wins[0];
      if (!win || Date.now() > Number(win.expires_at)) {
        return jsonResponse({ ok: false, error: 'pairing_window_closed' }, 403);
      }
      if (Number(win.attempts) >= MAX_PAIR_ATTEMPTS) {
        return jsonResponse({ ok: false, error: 'pairing_rate_limited' }, 429);
      }
      this.sql.exec('UPDATE pair_state SET attempts = attempts + 1 WHERE pc_id = ?', pcId);
      const body = await request.json().catch(() => ({}));
      if (!body.deviceId || !body.publicKey || !body.hmac) {
        return jsonResponse({ ok: false, error: 'invalid_pair_request' }, 400);
      }
      if ((await sha256Base64Url(body.publicKey)).slice(0, 22) !== body.deviceId) {
        return jsonResponse({ ok: false, error: 'device_id_mismatch' }, 400);
      }
      let sentToPc = false;
      for (const sock of this.ctx.getWebSockets()) {
        const meta = sock.deserializeAttachment();
        if (meta && meta.authenticated && meta.role === 'pc' && meta.pcId === pcId) {
          this._send(sock, {
            type: 'pair.request',
            pcId,
            deviceId: body.deviceId,
            publicKey: body.publicKey,
            name: String(body.name || 'Phone').slice(0, 64),
            hmac: body.hmac,
          });
          sentToPc = true;
        }
      }
      return jsonResponse(sentToPc ? { ok: true, pending: true } : { ok: false, error: 'pc_offline' }, sentToPc ? 202 : 503);
    }

    const wsMatch = url.pathname.match(/^\/v1\/pc\/([^/]+)\/ws$/);
    if (wsMatch && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pcId = decodeURIComponent(wsMatch[1]);
      const role = url.searchParams.get('role') === 'pc' ? 'pc' : 'phone';
      const deviceId = role === 'pc' ? 'pc' : String(url.searchParams.get('deviceId') || '');
      const nonceBytes = crypto.getRandomValues(new Uint8Array(24));
      const nonce = toBase64Url(nonceBytes);
      const nonceExp = Date.now() + 60_000;

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.ctx.acceptWebSocket(server, [`pc:${pcId}`, `role:${role}`]);
      server.serializeAttachment({ pcId, role, deviceId, authenticated: false, nonce, nonceExp });
      this._send(server, { type: 'auth.challenge', nonce, expiresAt: nonceExp });
      return new Response(null, { status: 101, webSocket: client });
    }

    return jsonResponse({ ok: false, error: 'not_found' }, 404);
  }

  async webSocketMessage(ws, raw) {
    const meta = ws.deserializeAttachment();
    if (!meta) return;
    const rawStr = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    const rawBytes = new TextEncoder().encode(rawStr).byteLength;
    let msg;
    try {
      msg = JSON.parse(rawStr);
    } catch {
      return;
    }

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
        const rows = this.sql.exec('SELECT public_key FROM pc_identity WHERE pc_id = ?', meta.pcId).toArray();
        pubKey = rows[0]?.public_key || msg.publicKey || null;
        if (pubKey && !rows.length) {
          this.sql.exec('INSERT INTO pc_identity (pc_id, public_key) VALUES (?, ?)', meta.pcId, pubKey);
        }
      } else {
        const rows = this.sql.exec('SELECT public_key, revoked FROM devices WHERE device_id = ? AND pc_id = ?', meta.deviceId, meta.pcId).toArray();
        const dev = rows[0];
        if (!dev || Number(dev.revoked)) {
          this._send(ws, { type: 'device.revoked', deviceId: meta.deviceId });
          ws.close(4003, 'device_revoked');
          return;
        }
        pubKey = dev.public_key;
      }
      if (!pubKey || !(await verifyEcdsa(pubKey, `${meta.role}:${meta.deviceId}:${msg.nonce}`, msg.signature))) {
        this._send(ws, { type: 'error', code: 'bad_signature', message: 'Signature verification failed.' });
        ws.close(4001, 'bad_signature');
        return;
      }

      meta.authenticated = true;
      ws.serializeAttachment(meta);

      if (meta.role === 'phone') {
        let pcOnline = false;
        for (const other of this.ctx.getWebSockets()) {
          const om = other.deserializeAttachment();
          if (om && om.authenticated && om.pcId === meta.pcId && om.role === 'pc') {
            pcOnline = true;
            break;
          }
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
          this.sql.exec(
            'INSERT INTO pc_identity (pc_id, public_key) VALUES (?, ?) ON CONFLICT(pc_id) DO UPDATE SET public_key = excluded.public_key',
            meta.pcId,
            msg.pcPublicKey
          );
        }
        this.sql.exec(
          'INSERT INTO pair_state (pc_id, expires_at, attempts) VALUES (?, ?, 0) ON CONFLICT(pc_id) DO UPDATE SET expires_at = excluded.expires_at, attempts = 0',
          meta.pcId,
          Date.now() + Math.min(Number(msg.ttlMs || 120_000), 300_000)
        );
        return;
      }
      if (msg.type === 'pair.result' && msg.deviceId) {
        const pcRow = this.sql.exec('SELECT public_key FROM pc_identity WHERE pc_id = ?', meta.pcId).toArray()[0];
        this.sql.exec(
          'INSERT INTO pair_results (pair_key, approved, pc_public_key, pc_name, ts) VALUES (?, ?, ?, ?, ?) ON CONFLICT(pair_key) DO UPDATE SET approved = excluded.approved, pc_public_key = excluded.pc_public_key, pc_name = excluded.pc_name, ts = excluded.ts',
          `${meta.pcId}:${msg.deviceId}`,
          msg.approved ? 1 : 0,
          pcRow?.public_key || '',
          msg.pcName || 'ARIAL — Windows',
          Date.now()
        );
        if (msg.approved && msg.publicKey) {
          this.sql.exec(
            'INSERT INTO devices (device_id, pc_id, public_key, name, revoked, last_seen) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(device_id) DO UPDATE SET public_key = excluded.public_key, name = excluded.name, revoked = 0, last_seen = excluded.last_seen',
            msg.deviceId,
            meta.pcId,
            msg.publicKey,
            String(msg.name || 'Phone').slice(0, 64),
            Date.now()
          );
        }
        return;
      }
      if (msg.type === 'device.revoke' && msg.deviceId) {
        this.sql.exec('UPDATE devices SET revoked = 1 WHERE device_id = ? AND pc_id = ?', msg.deviceId, meta.pcId);
        for (const other of this.ctx.getWebSockets()) {
          const om = other.deserializeAttachment();
          if (om && om.pcId === meta.pcId && om.deviceId === msg.deviceId) {
            this._send(other, { type: 'device.revoked', deviceId: msg.deviceId });
            try { other.close(4003, 'device_revoked'); } catch {}
          }
        }
        return;
      }
    }

    const targetRole = meta.role === 'pc' ? 'phone' : 'pc';
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      const om = other.deserializeAttachment();
      if (om && om.authenticated && om.pcId === meta.pcId && om.role === targetRole) {
        if (msg.targetDeviceId && om.deviceId !== msg.targetDeviceId) continue;
        this._send(other, { ...msg, fromDeviceId: meta.deviceId });
      }
    }
  }

  webSocketClose(ws) {
    const meta = ws.deserializeAttachment();
    if (meta && meta.authenticated) {
      this._broadcastPresence(meta.pcId, meta.role, false, meta.deviceId);
    }
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, mode: 'free-fixed-worker', stun: FREE_STUN_SERVERS });
    }
    if (request.method === 'POST' && url.pathname === '/v1/turn') {
      return jsonResponse({ ok: true, iceServers: FREE_STUN_SERVERS, ttl: 3600, freeMode: true });
    }

    const relayMatch = url.pathname.match(/^\/v1\/(?:pair|pc)\/([^/]+)/);
    if (relayMatch) {
      const pcId = decodeURIComponent(relayMatch[1]);
      const id = env.PC_RELAY.idFromName(pcId);
      return env.PC_RELAY.get(id).fetch(request);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return jsonResponse({ ok: false, error: 'not_found' }, 404);
  },
};
