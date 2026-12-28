'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec, execFile } = require('child_process');
const { WebSocketServer } = require('ws');
const { getCanonicalIdentity, buildIdentityPromptBlock, applyIdentityGuard } = require('./arial-identity');
const { BLOCKED_MODULES, buildCapabilityRegistry } = require('./remote-capability-registry');
const { searchWithOwnKeys } = require('./web-search');
const { KNOWN_CHARACTERS } = require('./active-character');

const PROTOCOL_VERSION = 1;
const DEFAULT_PORT = Number(process.env.ARIAL_REMOTE_PORT) || 5174;
const PAIRING_TTL_MS = 15 * 60 * 1000;
const DEDUP_TTL_MS = 5 * 60 * 1000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_FILE_UPLOAD_BYTES = 25 * 1024 * 1024;
const BLOCKED_UPLOAD_EXTS = new Set(['.exe', '.bat', '.cmd', '.ps1', '.vbs', '.vbe', '.msi', '.dll', '.scr', '.hta', '.com', '.pif', '.sh']);

const DEFAULT_PERMISSIONS = {
  screenView: true,
  inputControl: true,
  fileTransfer: true,
  clipboardSync: false,
  systemControl: false,
  aiExecution: true,
};

function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(nets)) {
    if (!Array.isArray(addrs)) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const lower = name.toLowerCase();
      const isVirtual = /vethernet|wsl|hyper-v|virtualbox|vmware|docker|loopback/.test(lower);
      candidates.push({ name, address: addr.address, priority: isVirtual ? 2 : 1 });
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base || 'upload.bin';
}

function wrapPcmAsWav(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]);
}

function splitSpeechChunks(text, firstMax = 180, nextMax = 320) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]*\s*/g) || [clean];
  const chunks = [];
  let buf = '';
  let limit = firstMax;
  for (const s of sentences) {
    if (buf && (buf.length + s.length) > limit) {
      chunks.push(buf.trim());
      buf = s;
      limit = nextMax;
    } else {
      buf += s;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.slice(0, 8);
}

class RemoteServer {
  constructor(opts = {}) {
    this.userDataDir = opts.userDataDir;
    const candidateVideos = [
      opts.videosDir,
      path.join(__dirname, '..', '..', 'dist', 'videos'),
      path.join(__dirname, '..', '..', 'videos'),
      path.join(__dirname, '..', '..', 'resources', 'videos'),
    ].filter(Boolean);
    this.videosDir = candidateVideos.find((d) => fs.existsSync(d)) || candidateVideos[0];
    this.transfersDir = opts.transfersDir || path.join(os.homedir(), 'Documents', 'ARIAL Transfers');
    this.port = opts.port ?? DEFAULT_PORT;
    this.actualPort = null;

    this.getMainWindow = opts.getMainWindow || (() => null);
    this.allowHeadlessFallback = Boolean(opts.allowHeadlessFallback);
    this.getComputerManager = opts.getComputerManager || (() => null);
    this.getVoiceBetaManager = opts.getVoiceBetaManager || (() => null);
    this.getVoiceProfile = opts.getVoiceProfile || (() => null);
    this.getFileMemoryService = opts.getFileMemoryService || (() => null);
    this.getActiveCharacter = opts.getActiveCharacter || (() => ({ character: 'ARIAL', characterId: 'female_girlfriend', voiceName: 'Aoede', look: 'waves' }));
    this.setActiveCharacterFn = opts.setActiveCharacter || null;
    this.getConfiguredProviders = opts.getConfiguredProviders || (() => ({ providers: [] }));
    this.onStatusChange = opts.onStatusChange || (() => {});
    this.onDesktopSessionEvent = opts.onDesktopSessionEvent || (() => {});

    this.devicesPath = path.join(this.userDataDir, 'remote-devices.json');
    this.notesPath = path.join(this.userDataDir, 'remote-notes.json');
    this.devices = this._loadJson(this.devicesPath, []);
    this.notes = this._loadJson(this.notesPath, []);
    this.pairingSessions = new Map();
    this.pairRateLimit = new Map();
    this.sockets = new Map();
    this.dedupCache = new Map();
    this.audioCache = new Map();
    this.pendingApprovals = new Map();
    this.tasks = [];

    this.sessionId = 'sess_' + crypto.randomBytes(6).toString('hex');
    this.agentState = 'listening';
    this.voiceMode = 'new';
    this.activeLook = 'waves';
    this.eventSeq = 0;
    this.recentEvents = [];
    this.conversationHistory = [];
    this.pendingPcWaiter = null;
    this.activeRemoteRequestId = null;
    this.audioInputBuffers = new Map();

    this.capabilities = buildCapabilityRegistry({
      getComputerManager: this.getComputerManager,
      getFileMemoryService: this.getFileMemoryService,
      getConfiguredProviders: this.getConfiguredProviders,
      webSearchFn: searchWithOwnKeys,
    });

    this.httpServer = null;
    this.wss = null;
    this.running = false;
  }

  _loadJson(filePath, fallback) {
    try {
      if (!fs.existsSync(filePath)) return fallback;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  _saveJson(filePath, data) {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (err) {
      console.warn('[Remote] Persist failed:', err.message);
    }
  }

  _saveDevices() { this._saveJson(this.devicesPath, this.devices); }
  _saveNotes() { this._saveJson(this.notesPath, this.notes); }

  _notifyStatus() {
    try { this.onStatusChange(this.getStatus()); } catch { /* */ }
  }

  broadcastEvent(eventObj) {
    const stamped = {
      v: PROTOCOL_VERSION,
      eventId: ++this.eventSeq,
      sessionId: this.sessionId,
      ts: Date.now(),
      ...eventObj,
    };
    this.recentEvents.push(stamped);
    if (this.recentEvents.length > 60) this.recentEvents.shift();
    const payload = JSON.stringify(stamped);
    for (const set of this.sockets.values()) {
      for (const ws of set) {
        try { if (ws.readyState === 1) ws.send(payload); } catch { /* */ }
      }
    }
    try { this.onDesktopSessionEvent(stamped); } catch { /* */ }
    try {
      const win = this.getMainWindow();
      if (win && !win.isDestroyed()) win.webContents.send('remote:session-event', stamped);
    } catch { /* */ }
    return stamped;
  }

  syncDesktopChat(chats) {
    if (!Array.isArray(chats) || chats.length === 0) return;
    const latest = chats[chats.length - 1];
    const msgs = Array.isArray(latest?.messages) ? latest.messages : [];
    const mapped = msgs.slice(-24).map((m) => ({
      id: m.id || ('msg_' + crypto.randomBytes(4).toString('hex')),
      role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
      text: String(m.content || m.text || ''),
      source: m.source || 'desktop',
      ts: m.timestamp || Date.now(),
    })).filter((m) => m.text);
    this.conversationHistory = mapped;
    this.broadcastEvent({ type: 'session-sync', source: 'desktop', history: mapped });
  }

  syncDesktopAgentState(state, detail = {}) {
    const raw = String(state || 'listening').toLowerCase();
    const mapped = raw === 'starting' ? 'thinking'
      : raw === 'ready' ? 'listening'
      : raw === 'stopped' || raw === 'off' ? 'idle'
      : raw;
    this.agentState = mapped;
    this.broadcastEvent({ type: 'agent-state', state: this.agentState, rawState: raw, source: 'desktop', ...detail });
  }

  syncDesktopWorkEvent(ev = {}) {
    const kind = String(ev.kind || '');
    const state = kind === 'done'
      ? (ev.status === 'failed' ? 'failed' : 'completed')
      : 'executing';
    const taskId = ev.desk || ev.task || ('work_' + Date.now());
    const taskTitle = ev.task || ev.report || ev.step || 'PC Agent Task';
    if (ev.task) {
      const existing = this.tasks.findIndex((t) => t.id === taskId);
      const item = { id: taskId, task: taskTitle, status: state, createdAt: Date.now(), detail: ev.report || ev.error || '' };
      if (existing >= 0) this.tasks[existing] = item;
      else {
        this.tasks.unshift(item);
        if (this.tasks.length > 30) this.tasks.pop();
      }
    }
    this.broadcastEvent({
      type: 'task-state',
      requestId: this.activeRemoteRequestId,
      taskId,
      task: taskTitle,
      state,
      kind,
      detail: ev.report || ev.error || '',
      tasks: this.tasks,
      source: 'desktop',
    });
  }

  syncDesktopComputerEvent(ev = {}) {
    const type = String(ev.type || '');
    const state = type === 'done' ? 'completed'
      : type === 'error' ? 'failed'
      : type === 'cancelled' ? 'cancelled'
      : 'executing';
    const taskId = ev.taskId || ev.id || ('comp_' + Date.now());
    const taskTitle = ev.task || ev.summary || ev.step || 'Desktop Action';
    this.broadcastEvent({
      type: 'task-state',
      requestId: this.activeRemoteRequestId,
      taskId,
      task: taskTitle,
      state,
      detail: ev.summary || ev.error || '',
      source: 'desktop',
    });
  }

  setVoiceMode(mode) {
    let raw = mode;
    if (mode && typeof mode === 'object') {
      if (mode.lane === 'beta') raw = 'new';
      else if (mode.lane === 'standard') raw = 'classic';
      else raw = mode.mode || mode.voiceAssistantMode;
    }
    const clean = raw === 'classic' || raw === 'standard' ? 'classic' : 'new';
    if (this.voiceMode !== clean) {
      this.voiceMode = clean;
      this.broadcastEvent({ type: 'mode-sync', mode: clean, source: 'desktop' });
    }
    return this.voiceMode;
  }

  deliverPcDelta({ text, id } = {}) {
    const clean = String(text || '').trim();
    if (!clean) return { ok: false };
    if (this.pendingPcWaiter?.touch) {
      try { this.pendingPcWaiter.touch(); } catch { /* */ }
    }
    this.broadcastEvent({
      type: 'ai-delta',
      requestId: this.activeRemoteRequestId || id || null,
      text: clean,
      source: 'pc',
    });
    return { ok: true };
  }

  syncCharacter(patch = {}) {
    const cur = this.getActiveCharacter() || {};
    if (patch.look && ['waves', 'bob', 'silk'].includes(patch.look)) {
      this.activeLook = patch.look;
    }
    const payload = {
      character: patch.character || cur.character || 'ARIAL',
      characterId: patch.characterId || cur.characterId || 'female_girlfriend',
      voiceName: patch.voiceName || cur.voiceName || 'Aoede',
      look: this.activeLook || cur.look || 'waves',
    };
    this.broadcastEvent({ type: 'character-sync', ...payload, source: 'desktop' });
    return payload;
  }

  async deliverPcResponse({ text, id } = {}) {
    const clean = String(text || '').trim();
    if (!clean) return { ok: false };
    if (this.pendingPcWaiter) {
      const resolve = typeof this.pendingPcWaiter === 'function' ? this.pendingPcWaiter : this.pendingPcWaiter.resolve;
      this.pendingPcWaiter = null;
      resolve({ ok: true, text: clean, id });
      return { ok: true, matched: true };
    }
    const reqId = id || ('pc_' + Date.now());
    const streamed = await this._streamPcVoiceChunks(reqId, clean);
    this.broadcastEvent({
      type: 'ai-response',
      requestId: reqId,
      message: clean,
      ok: true,
      audioUrl: streamed?.firstAudioUrl || null,
      audioChunkCount: streamed?.count || 0,
      voiceName: streamed?.voiceName || this.getActiveCharacter()?.voiceName || 'Aoede',
      voiceSource: streamed?.voiceSource || 'pc-unavailable',
      source: 'pc',
    });
    return { ok: true, broadcasted: true };
  }

  async start() {
    if (this.running) return this.getStatus();

    this.httpServer = http.createServer((req, res) => this._handleHttp(req, res));
    this.wss = new WebSocketServer({ server: this.httpServer, path: '/ws' });
    this.wss.on('connection', (ws, req) => this._handleWsConnection(ws, req));

    await new Promise((resolve, reject) => {
      const onErr = (err) => {
        if (err.code === 'EADDRINUSE' && this.port !== 0) {
          this.httpServer.listen(0, '0.0.0.0', () => {
            this.actualPort = this.httpServer.address().port;
            this.running = true;
            resolve();
          });
        } else {
          reject(err);
        }
      };
      this.httpServer.once('error', onErr);
      this.httpServer.listen(this.port, '0.0.0.0', () => {
        this.httpServer.removeListener('error', onErr);
        this.actualPort = this.httpServer.address().port;
        this.running = true;
        resolve();
      });
    });

    return this.getStatus();
  }

  stop() {
    this.running = false;
    this.broadcastEvent({ type: 'server-shutdown' });
    for (const set of this.sockets.values()) {
      for (const ws of set) {
        try { ws.close(1001, 'Desktop shutting down'); } catch { /* */ }
      }
    }
    this.sockets.clear();
    if (this.wss) { try { this.wss.close(); } catch { /* */ } this.wss = null; }
    if (this.httpServer) { try { this.httpServer.close(); } catch { /* */ } this.httpServer = null; }
  }

  _cleanExpiredPairings() {
    const now = Date.now();
    for (const [code, s] of this.pairingSessions.entries()) {
      if (s.expiresAt <= now || s.used) this.pairingSessions.delete(code);
    }
  }

  _cleanDedup() {
    const now = Date.now();
    for (const [k, entry] of this.dedupCache.entries()) {
      if (now - entry.ts > DEDUP_TTL_MS) this.dedupCache.delete(k);
    }
  }

  createPairingSession(ttlMs = PAIRING_TTL_MS) {
    this._cleanExpiredPairings();
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const expiresAt = Date.now() + ttlMs;
    this.pairingSessions.set(code, { code, createdAt: Date.now(), expiresAt, used: false });
    if (ttlMs <= 0) {
      const info = this.getPairingInfo();
      return { ...info, pairingCode: code, expiresAt };
    }
    return this.getPairingInfo(code);
  }

  getPairingInfo(explicitCode = null) {
    this._cleanExpiredPairings();
    const lan = getLanAddresses();
    const host = lan[0]?.address || '127.0.0.1';
    const port = this.actualPort || this.port;
    const baseUrl = `http://${host}:${port}`;

    let session = explicitCode ? this.pairingSessions.get(explicitCode) : null;
    if (!session) {
      const minRemaining = Date.now() + 2 * 60 * 1000;
      for (const s of this.pairingSessions.values()) {
        if (!s.used && s.expiresAt > minRemaining) { session = s; break; }
      }
    }
    if (!session) {
      const code = crypto.randomBytes(4).toString('hex').toUpperCase();
      session = { code, createdAt: Date.now(), expiresAt: Date.now() + PAIRING_TTL_MS, used: false };
      this.pairingSessions.set(code, session);
    }

    return {
      v: PROTOCOL_VERSION,
      baseUrl,
      host,
      port,
      lanAddresses: lan.map((l) => l.address),
      pairingCode: session.code,
      expiresAt: session.expiresAt,
      qrUrl: `${baseUrl}/?pair=${encodeURIComponent(session.code)}&v=${PROTOCOL_VERSION}`,
    };
  }

  claimPairing(code, deviceName = 'Android Phone', remoteIp = 'local') {
    const now = Date.now();
    const rl = this.pairRateLimit.get(remoteIp) || { count: 0, resetAt: now + 60000 };
    if (now > rl.resetAt) { rl.count = 0; rl.resetAt = now + 60000; }
    if (++rl.count > 20) {
      this.pairRateLimit.set(remoteIp, rl);
      return { ok: false, status: 429, error: 'Too many pairing attempts. Wait a minute.' };
    }
    this.pairRateLimit.set(remoteIp, rl);

    this._cleanExpiredPairings();
    const cleanCode = String(code || '').trim().toUpperCase();
    const session = this.pairingSessions.get(cleanCode);
    if (!session || session.used || session.expiresAt <= now) {
      const reason = !session ? 'not_found' : session.used ? 'already_used' : 'expired';
      console.warn(`[Remote:Pair] Rejected pairing attempt (${reason}, activeSessions=${this.pairingSessions.size})`);
      return { ok: false, status: 401, error: 'Pairing code is invalid or expired.' };
    }
    session.used = true;
    this.pairingSessions.delete(cleanCode);

    const deviceId = 'dev_' + crypto.randomBytes(6).toString('hex');
    const deviceToken = 'ar_tok_' + crypto.randomBytes(24).toString('hex');
    const cleanName = String(deviceName || 'Android Phone').trim().slice(0, 48) || 'Android Phone';

    const record = {
      id: deviceId,
      name: cleanName,
      tokenHash: sha256(deviceToken),
      permissions: { ...DEFAULT_PERMISSIONS },
      createdAt: now,
      lastSeenAt: now,
    };
    this.devices.push(record);
    this._saveDevices();
    this._notifyStatus();

    return {
      ok: true,
      v: PROTOCOL_VERSION,
      deviceId,
      deviceName: cleanName,
      deviceToken,
      pcName: os.hostname(),
      permissions: record.permissions,
      identity: getCanonicalIdentity(),
    };
  }

  authenticateToken(token) {
    if (typeof token !== 'string' || !token.trim()) return null;
    const hash = sha256(token.trim());
    const dev = this.devices.find((d) => d.tokenHash === hash);
    if (!dev) return null;
    if (!dev.permissions) dev.permissions = { ...DEFAULT_PERMISSIONS };
    dev.lastSeenAt = Date.now();
    return dev;
  }

  setDevicePermissions(deviceId, patch = {}) {
    const dev = this.devices.find((d) => d.id === deviceId);
    if (!dev) return null;
    dev.permissions = { ...(dev.permissions || DEFAULT_PERMISSIONS) };
    for (const key of Object.keys(DEFAULT_PERMISSIONS)) {
      if (typeof patch[key] === 'boolean') dev.permissions[key] = patch[key];
    }
    this._saveDevices();
    this._notifyStatus();
    return dev.permissions;
  }

  revokeDevice(deviceId) {
    const idx = this.devices.findIndex((d) => d.id === deviceId);
    if (idx === -1) return false;
    this.devices.splice(idx, 1);
    this._saveDevices();
    const set = this.sockets.get(deviceId);
    if (set) {
      for (const ws of set) {
        try {
          ws.send(JSON.stringify({ type: 'token-revoked' }));
          ws.close(4003, 'Session revoked by desktop');
        } catch { /* */ }
      }
      this.sockets.delete(deviceId);
    }
    this._notifyStatus();
    return true;
  }

  revokeAll() {
    const count = this.devices.length;
    this.devices = [];
    this._saveDevices();
    for (const set of this.sockets.values()) {
      for (const ws of set) {
        try {
          ws.send(JSON.stringify({ type: 'token-revoked' }));
          ws.close(4003, 'All remote sessions revoked');
        } catch { /* */ }
      }
    }
    this.sockets.clear();
    this._notifyStatus();
    return count;
  }

  getConnectedDeviceIds() {
    const out = [];
    for (const [id, set] of this.sockets.entries()) {
      if (set.size > 0) out.push(id);
    }
    return out;
  }

  getStatus() {
    const pairing = this.running ? this.getPairingInfo() : null;
    const connectedIds = new Set(this.getConnectedDeviceIds());
    return {
      running: this.running,
      port: this.actualPort || this.port,
      baseUrl: pairing?.baseUrl || null,
      qrUrl: pairing?.qrUrl || null,
      pairingCode: pairing?.pairingCode || null,
      expiresAt: pairing?.expiresAt || null,
      lanAddresses: pairing?.lanAddresses || [],
      connectedCount: connectedIds.size,
      devices: this.devices.map((d) => ({
        id: d.id,
        name: d.name,
        connected: connectedIds.has(d.id),
        permissions: d.permissions || { ...DEFAULT_PERMISSIONS },
        createdAt: d.createdAt,
        lastSeenAt: d.lastSeenAt,
      })),
    };
  }

  _sendJson(res, status, obj) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(obj));
  }

  _readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
    return new Promise((resolve, reject) => {
      let total = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          const text = Buffer.concat(chunks).toString('utf8').trim();
          resolve(text ? JSON.parse(text) : {});
        } catch {
          reject(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 }));
        }
      });
      req.on('error', reject);
    });
  }

  _streamMediaFile(req, res, filePath) {
    fs.stat(filePath, (err, stats) => {
      if (err) { res.writeHead(404); return res.end('Not Found'); }
      const range = req.headers.range;
      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stats.size - 1;
        if (start >= stats.size || end >= stats.size) {
          res.writeHead(416, { 'Content-Range': `bytes */${stats.size}` });
          return res.end();
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stats.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': 'video/mp4',
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': stats.size,
          'Accept-Ranges': 'bytes',
        });
        fs.createReadStream(filePath).pipe(res);
      }
    });
  }

  async _handleHttp(req, res) {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const urlPath = urlObj.pathname;

    if (req.method === 'GET' && urlPath === '/api/health') {
      const id = getCanonicalIdentity();
      return this._sendJson(res, 200, {
        ok: true,
        v: PROTOCOL_VERSION,
        protocolVersion: PROTOCOL_VERSION,
        minMobileVersion: '3.1.29',
        app: id.appName,
        companion: id.companionProduct,
        version: id.version,
        running: this.running,
      });
    }

    if (req.method === 'GET' && urlPath === '/api/update/compatibility') {
      const id = getCanonicalIdentity();
      return this._sendJson(res, 200, {
        ok: true,
        desktopVersion: id.version,
        protocolVersion: PROTOCOL_VERSION,
        minMobileVersion: '3.1.29',
        recommendedMobileVersion: id.version,
      });
    }

    if (req.method === 'POST' && urlPath === '/api/pair/claim') {
      try {
        const body = await this._readJsonBody(req);
        const result = this.claimPairing(body.code, body.deviceName, req.socket?.remoteAddress || 'local');
        return this._sendJson(res, result.ok ? 200 : (result.status || 401), result);
      } catch (err) {
        return this._sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      }
    }

    if (req.method === 'GET' && urlPath.startsWith('/hologram/')) {
      const rawName = path.basename(urlPath).toLowerCase();
      const map = {
        'waves': 'light-female-1.mp4',
        'waves.mp4': 'light-female-1.mp4',
        'bob': 'light-female-bob-1.mp4',
        'bob.mp4': 'light-female-bob-1.mp4',
        'silk': 'light-female-silk-1.mp4',
        'silk.mp4': 'light-female-silk-1.mp4',
      };
      const targetName = map[rawName];
      if (!targetName) return this._sendJson(res, 404, { ok: false, error: 'Unknown hologram asset.' });
      return this._streamMediaFile(req, res, path.join(this.videosDir, targetName));
    }

    if (urlPath.startsWith('/api/')) {
      const authHeader = String(req.headers.authorization || '');
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
      const token = bearer || urlObj.searchParams.get('token') || '';
      const dev = this.authenticateToken(token);
      if (!dev) {
        return this._sendJson(res, 401, { ok: false, error: 'Unauthorized. Pair this device first.' });
      }

      if (req.method === 'GET' && urlPath === '/api/status') {
        return this._sendJson(res, 200, { ok: true, desktop: this._buildDesktopSnapshot(dev) });
      }

      if (req.method === 'GET' && urlPath === '/api/capabilities') {
        return this._sendJson(res, 200, {
          ok: true,
          capabilities: this.capabilities.map((c) => ({
            ...c,
            available: typeof c.available === 'function' ? c.available() : Boolean(c.available),
          })),
          blockedModules: BLOCKED_MODULES,
        });
      }

      if (req.method === 'GET' && urlPath === '/api/characters') {
        const cur = this.getActiveCharacter();
        const look = this.activeLook || cur.look || 'waves';
        return this._sendJson(res, 200, {
          ok: true,
          active: { ...cur, look, hologramUrl: `/hologram/${look}.mp4` },
          characters: Object.values(KNOWN_CHARACTERS),
          looks: ['waves', 'bob', 'silk'],
        });
      }

      if (req.method === 'POST' && urlPath === '/api/character') {
        try {
          const body = await this._readJsonBody(req);
          let updated = this.getActiveCharacter();
          if (this.setActiveCharacterFn && (body.characterId || body.character)) {
            updated = this.setActiveCharacterFn(body);
          }
          const synced = this.syncCharacter({ ...updated, look: body.look });
          return this._sendJson(res, 200, { ok: true, character: synced });
        } catch (err) {
          return this._sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      if (req.method === 'GET' && urlPath === '/api/notes') {
        return this._sendJson(res, 200, { ok: true, notes: this.notes });
      }

      if (req.method === 'POST' && urlPath === '/api/notes') {
        try {
          const body = await this._readJsonBody(req);
          const title = String(body.title || '').trim();
          const content = String(body.content || '').trim();
          if (!title && !content) return this._sendJson(res, 400, { ok: false, error: 'Title or content is required.' });
          const note = {
            id: body.id || ('note_' + crypto.randomBytes(6).toString('hex')),
            title: title || 'Untitled',
            content,
            isTodo: Boolean(body.isTodo),
            completed: Boolean(body.completed),
            revision: 1,
            updatedAt: Date.now(),
          };
          this.notes.unshift(note);
          this._saveNotes();
          this.broadcastEvent({ type: 'notes-sync', notes: this.notes });
          return this._sendJson(res, 200, { ok: true, note });
        } catch (err) {
          return this._sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      if (req.method === 'PUT' && urlPath.startsWith('/api/notes/')) {
        try {
          const id = decodeURIComponent(urlPath.slice('/api/notes/'.length));
          const body = await this._readJsonBody(req);
          const idx = this.notes.findIndex((n) => n.id === id);
          if (idx === -1) return this._sendJson(res, 404, { ok: false, error: 'Note not found.' });
          const cur = this.notes[idx];
          if (body.expectedRevision !== undefined && Number(body.expectedRevision) !== cur.revision) {
            return this._sendJson(res, 409, { ok: false, error: 'Revision conflict.', current: cur });
          }
          const updated = {
            ...cur,
            title: body.title !== undefined ? String(body.title) : cur.title,
            content: body.content !== undefined ? String(body.content) : cur.content,
            isTodo: body.isTodo !== undefined ? Boolean(body.isTodo) : cur.isTodo,
            completed: body.completed !== undefined ? Boolean(body.completed) : cur.completed,
            revision: cur.revision + 1,
            updatedAt: Date.now(),
          };
          this.notes[idx] = updated;
          this._saveNotes();
          this.broadcastEvent({ type: 'notes-sync', notes: this.notes });
          return this._sendJson(res, 200, { ok: true, note: updated });
        } catch (err) {
          return this._sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      if (req.method === 'DELETE' && urlPath.startsWith('/api/notes/')) {
        const id = decodeURIComponent(urlPath.slice('/api/notes/'.length));
        const before = this.notes.length;
        this.notes = this.notes.filter((n) => n.id !== id);
        if (this.notes.length === before) return this._sendJson(res, 404, { ok: false, error: 'Note not found.' });
        this._saveNotes();
        this.broadcastEvent({ type: 'notes-sync', notes: this.notes });
        return this._sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && urlPath === '/api/unpair') {
        this.revokeDevice(dev.id);
        return this._sendJson(res, 200, { ok: true, unpaired: true });
      }

      if (req.method === 'POST' && urlPath === '/api/permissions') {
        try {
          const body = await this._readJsonBody(req);
          const perms = this.setDevicePermissions(dev.id, body);
          return this._sendJson(res, 200, { ok: true, permissions: perms });
        } catch (err) {
          return this._sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      if (req.method === 'POST' && urlPath === '/api/files/upload') {
        if (!dev.permissions.fileTransfer) {
          return this._sendJson(res, 403, { ok: false, error: 'File transfer permission is disabled.' });
        }
        try {
          const body = await this._readJsonBody(req, MAX_FILE_UPLOAD_BYTES);
          const filename = sanitizeFilename(body.name);
          const ext = path.extname(filename).toLowerCase();
          if (BLOCKED_UPLOAD_EXTS.has(ext)) {
            return this._sendJson(res, 400, { ok: false, error: `File type '${ext}' is blocked for security.` });
          }
          const buf = Buffer.from(String(body.dataBase64 || ''), 'base64');
          if (buf.length > MAX_FILE_UPLOAD_BYTES) {
            return this._sendJson(res, 413, { ok: false, error: 'File exceeds 25 MB limit.' });
          }
          const digest = sha256(buf);
          if (body.sha256 && String(body.sha256).toLowerCase() !== digest) {
            return this._sendJson(res, 400, { ok: false, error: 'Upload checksum mismatch.' });
          }
          fs.mkdirSync(this.transfersDir, { recursive: true });
          const dest = path.join(this.transfersDir, `${Date.now()}_${filename}`);
          fs.writeFileSync(dest, buf);
          this.broadcastEvent({ type: 'transfer-complete', direction: 'upload', savedAs: path.basename(dest), bytes: buf.length, sha256: digest });
          return this._sendJson(res, 200, { ok: true, savedAs: path.basename(dest), bytes: buf.length, sha256: digest });
        } catch (err) {
          return this._sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      if (req.method === 'GET' && urlPath === '/api/files/list') {
        if (!dev.permissions.fileTransfer) {
          return this._sendJson(res, 403, { ok: false, error: 'File transfer permission is disabled.' });
        }
        try {
          if (!fs.existsSync(this.transfersDir)) return this._sendJson(res, 200, { ok: true, files: [] });
          const files = fs.readdirSync(this.transfersDir, { withFileTypes: true })
            .filter((e) => e.isFile())
            .map((e) => {
              const full = path.join(this.transfersDir, e.name);
              const st = fs.statSync(full);
              return { name: e.name, bytes: st.size, mtimeMs: st.mtimeMs };
            })
            .slice(0, 50);
          return this._sendJson(res, 200, { ok: true, files });
        } catch (err) {
          return this._sendJson(res, 500, { ok: false, error: err.message });
        }
      }

      if (req.method === 'GET' && urlPath === '/api/files/download') {
        if (!dev.permissions.fileTransfer) {
          return this._sendJson(res, 403, { ok: false, error: 'File transfer permission is disabled.' });
        }
        const safeName = path.basename(urlObj.searchParams.get('name') || '');
        const resolvedRoot = path.resolve(this.transfersDir);
        const target = path.resolve(resolvedRoot, safeName);
        if (!safeName || !target.startsWith(resolvedRoot + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
          return this._sendJson(res, 404, { ok: false, error: 'File not found.' });
        }
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${safeName}"`,
        });
        return fs.createReadStream(target).pipe(res);
      }

      if (req.method === 'POST' && urlPath === '/api/vision/analyze') {
        if (!dev.permissions.aiExecution) {
          return this._sendJson(res, 403, { ok: false, error: 'AI execution permission is disabled.' });
        }
        try {
          const body = await this._readJsonBody(req, 10 * 1024 * 1024);
          const imageBase64 = String(body.imageBase64 || '').trim();
          const mimeType = String(body.mimeType || 'image/jpeg').trim();
          const prompt = String(body.prompt || 'Describe what is in this image concisely.').trim();
          if (!imageBase64) return this._sendJson(res, 400, { ok: false, error: 'imageBase64 is required.' });
          this.broadcastEvent({ type: 'ai-thinking', requestId: body.requestId || null });
          const reply = await this._runAiInstruction(prompt, body.model, { imageBase64, mimeType });
          this.broadcastEvent({ type: 'ai-response', requestId: body.requestId || null, message: reply.text, ok: reply.ok, error: reply.error });
          return this._sendJson(res, reply.ok ? 200 : (reply.status || 502), reply);
        } catch (err) {
          return this._sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      if (req.method === 'GET' && urlPath.startsWith('/api/audio/')) {
        const audioId = path.basename(urlPath);
        const entry = this.audioCache.get(audioId);
        if (!entry || entry.expiresAt <= Date.now()) {
          return this._sendJson(res, 404, { ok: false, error: 'Audio clip expired or not found.' });
        }
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Content-Length': entry.wav.length,
          'Cache-Control': 'no-store',
        });
        return res.end(entry.wav);
      }

      if (req.method === 'POST' && urlPath === '/api/command') {
        try {
          const body = await this._readJsonBody(req);
          const result = await this._executeAuthorizedCommand(dev, body);
          return this._sendJson(res, result.ok ? 200 : (result.status || 400), result);
        } catch (err) {
          return this._sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        }
      }

      return this._sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' });
    }

    return this._sendJson(res, 404, { ok: false, error: 'Not Found' });
  }

  _handleWsConnection(ws, req) {
    const u = new URL(req.url || '/ws', 'http://localhost');
    const urlToken = u.searchParams.get('token') || '';
    let authedDevice = urlToken ? this.authenticateToken(urlToken) : null;

    if (urlToken && !authedDevice) {
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'authenticated', success: false, error: 'Invalid or revoked device token.' }));
      ws.close(4001, 'Unauthorized');
      return;
    }

    const bindDevice = (dev) => {
      authedDevice = dev;
      if (!this.sockets.has(dev.id)) this.sockets.set(dev.id, new Set());
      this.sockets.get(dev.id).add(ws);
      this._notifyStatus();
      ws.send(JSON.stringify({
        v: PROTOCOL_VERSION,
        type: 'authenticated',
        success: true,
        deviceId: dev.id,
        deviceName: dev.name,
        permissions: dev.permissions,
        desktop: this._buildDesktopSnapshot(dev),
      }));
    };

    if (authedDevice) bindDevice(authedDevice);

    const authTimer = !authedDevice ? setTimeout(() => {
      if (!authedDevice) {
        try {
          ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'authenticated', success: false, error: 'Authentication timeout.' }));
          ws.close(4001, 'Auth timeout');
        } catch { /* */ }
      }
    }, 10000) : null;

    ws.on('message', async (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch {
        ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'error', error: 'Malformed JSON message.' }));
        return;
      }

      if (msg.type === 'authenticate') {
        const dev = this.authenticateToken(msg.token);
        if (!dev) {
          ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'authenticated', success: false, error: 'Authentication denied.' }));
          ws.close(4001, 'Unauthorized');
          return;
        }
        if (authTimer) clearTimeout(authTimer);
        bindDevice(dev);
        return;
      }

      if (!authedDevice) {
        ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'error', error: 'Authenticate first.' }));
        return;
      }

      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'pong', ts: Date.now() }));
        return;
      }

      if (msg.type === 'audio-input-chunk') {
        const streamId = String(msg.streamId || authedDevice.id);
        const pcm = Buffer.from(String(msg.pcmBase64 || ''), 'base64');
        if (pcm.length > 0 && pcm.length <= 256 * 1024) {
          const list = this.audioInputBuffers.get(streamId) || [];
          if (list.length < 400) list.push(pcm);
          this.audioInputBuffers.set(streamId, list);
        }
        return;
      }

      if (msg.type === 'audio-input-end') {
        const streamId = String(msg.streamId || authedDevice.id);
        const chunks = this.audioInputBuffers.get(streamId) || [];
        this.audioInputBuffers.delete(streamId);
        const combined = chunks.length ? Buffer.concat(chunks) : Buffer.alloc(0);
        const voice = this.getVoiceBetaManager();
        if (combined.length > 0 && voice?._session && typeof voice._request === 'function') {
          try {
            await voice._request('POST', '/beta/turn', {
              state: 'start',
              audio: combined.toString('base64'),
              rate: Number(msg.sampleRate) || 16000,
            });
            await voice._request('POST', '/beta/turn', { state: 'end' });
          } catch { /* fallback to SpeechRecognizer turn if live session is idle */ }
        }
        return;
      }

      if (msg.type === 'cancel') {
        this.broadcastEvent({ type: 'mobile:cancel', requestId: msg.requestId || this.activeRemoteRequestId });
        try { this.getComputerManager()?.stop?.(); } catch { /* */ }
        try { this.getVoiceBetaManager()?.workStop?.({}); } catch { /* */ }
        return;
      }

      if (msg.type === 'command') {
        const res = await this._executeAuthorizedCommand(authedDevice, msg, (evt) => {
          try { ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...evt })); } catch { /* */ }
        });
        ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'command-result', requestId: msg.requestId || null, ...res }));
      }
    });

    ws.on('close', () => {
      if (authTimer) clearTimeout(authTimer);
      if (authedDevice && this.sockets.has(authedDevice.id)) {
        this.sockets.get(authedDevice.id).delete(ws);
        if (this.sockets.get(authedDevice.id).size === 0) this.sockets.delete(authedDevice.id);
        this._notifyStatus();
      }
    });
  }

  _buildDesktopSnapshot(dev) {
    const id = getCanonicalIdentity();
    const providers = this.getConfiguredProviders();
    const comp = this.getComputerManager();
    const voice = this.getVoiceBetaManager();
    const char = this.getActiveCharacter();

    return {
      v: PROTOCOL_VERSION,
      appName: id.appName,
      companionProduct: id.companionProduct,
      creator: id.creator,
      pcName: os.hostname(),
      platform: 'Windows',
      version: id.version,
      deviceId: dev?.id || null,
      deviceName: dev?.name || null,
      permissions: dev?.permissions || { ...DEFAULT_PERMISSIONS },
      character: char?.character || id.appName,
      characterId: char?.characterId || 'female_girlfriend',
      voiceName: char?.voiceName || 'Aoede',
      hologramLook: this.activeLook || char?.look || 'waves',
      sessionId: this.sessionId,
      agentState: this.agentState,
      voiceMode: this.voiceMode,
      sessionHistory: this.conversationHistory.slice(-20),
      tasks: this.tasks.slice(0, 20),
      notes: this.notes.slice(0, 50),
      providers: providers.providers || [],
      activeModel: providers.activeModel || 'gemini-3.5-flash-lite',
      computerBusy: Boolean(comp?.current),
      computerTask: comp?.current ? { id: comp.current.id, task: comp.current.task, status: comp.current.status } : null,
      voiceActive: Boolean(voice?._session),
      pairedCount: this.devices.length,
      connectedCount: this.getConnectedDeviceIds().length,
      eventSeq: this.eventSeq,
      recentEvents: this.recentEvents.slice(-15),
      timestamp: Date.now(),
    };
  }

  async _executeAuthorizedCommand(dev, payload, emitEvent = () => {}) {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 400, error: 'Invalid command payload.' };
    }
    const action = String(payload.action || '').trim();
    const requestId = payload.requestId ? String(payload.requestId) : null;
    const perms = dev.permissions || DEFAULT_PERMISSIONS;

    if (requestId) {
      this._cleanDedup();
      const key = `${dev.id}:${requestId}`;
      const cached = this.dedupCache.get(key);
      if (cached) return { ...cached.result, deduplicated: true };
    }

    const recordAndReturn = (res) => {
      if (requestId) this.dedupCache.set(`${dev.id}:${requestId}`, { ts: Date.now(), result: res });
      return res;
    };

    switch (action) {
      case 'status':
      case 'system:status':
        return recordAndReturn({ ok: true, desktop: this._buildDesktopSnapshot(dev) });

      case 'permissions:set': {
        const next = this.setDevicePermissions(dev.id, payload.permissions || {});
        return recordAndReturn({ ok: true, permissions: next });
      }

      case 'system:lock': {
        if (!perms.systemControl) return { ok: false, status: 403, error: 'System control permission is disabled.', code: 'FORBIDDEN' };
        if (payload.confirmed !== true) return { ok: false, status: 400, error: 'Confirmation required to lock PC.', code: 'CONFIRMATION_REQUIRED' };
        exec('rundll32.exe user32.dll,LockWorkStation');
        return recordAndReturn({ ok: true, message: 'PC lock requested.' });
      }

      case 'computer:run': {
        if (!perms.aiExecution) return { ok: false, status: 403, error: 'AI execution permission is disabled.', code: 'FORBIDDEN' };
        const task = String(payload.task || '').trim();
        if (!task) return recordAndReturn({ ok: false, status: 400, error: 'Task description is required.' });
        const comp = this.getComputerManager();
        const runFn = comp?.runTask || comp?.run;
        if (!runFn) return recordAndReturn({ ok: false, status: 503, error: 'PC task runner unavailable.' });
        const res = await runFn.call(comp, { task, maxSteps: Number(payload.maxSteps) || 30, source: 'remote' });
        if (res?.ok !== false) {
          const tItem = { id: res?.taskId || ('task_' + Date.now()), task, status: 'running', createdAt: Date.now() };
          this.tasks.unshift(tItem);
          if (this.tasks.length > 30) this.tasks.pop();
          this.broadcastEvent({ type: 'task-state', state: 'executing', taskId: tItem.id, task, tasks: this.tasks });
        }
        return recordAndReturn({ ok: Boolean(res?.ok !== false), started: Boolean(res?.ok !== false), task: res, error: res?.error });
      }

      case 'computer:stop': {
        const comp = this.getComputerManager();
        if (comp?.stop) {
          comp.stop();
          return recordAndReturn({ ok: true, message: 'Computer task stop requested.' });
        }
        return recordAndReturn({ ok: false, status: 404, error: 'Computer manager unavailable.' });
      }

      case 'memory:list': {
        if (!perms.aiExecution) return { ok: false, status: 403, error: 'AI execution permission is disabled.', code: 'FORBIDDEN' };
        const mem = this.getFileMemoryService();
        if (!mem?.store?.scan) return recordAndReturn({ ok: false, status: 503, error: 'File memory service unavailable.' });
        const entries = mem.store.scan();
        return recordAndReturn({ ok: true, entries: Array.isArray(entries) ? entries.slice(0, 50) : [] });
      }

      case 'memory:write': {
        if (!perms.aiExecution) return { ok: false, status: 403, error: 'AI execution permission is disabled.', code: 'FORBIDDEN' };
        const text = String(payload.text || '').trim();
        if (!text) return recordAndReturn({ ok: false, status: 400, error: 'Memory text is required.' });
        const mem = this.getFileMemoryService();
        if (!mem?.store?.write) return recordAndReturn({ ok: false, status: 503, error: 'File memory service unavailable.' });
        const slug = `/memories/remote-${Date.now()}.md`;
        const res = mem.store.write(slug, text);
        return recordAndReturn({ ok: Boolean(res?.ok !== false), path: slug });
      }

      case 'web:search': {
        if (!perms.aiExecution) return { ok: false, status: 403, error: 'AI execution permission is disabled.', code: 'FORBIDDEN' };
        const query = String(payload.query || '').trim();
        if (!query) return recordAndReturn({ ok: false, status: 400, error: 'Search query is required.' });
        const prov = this.getConfiguredProviders();
        const result = await searchWithOwnKeys({
          keys: { geminiKey: prov.geminiKey, openrouterKey: prov.openrouterKey, anthropicKey: prov.anthropicKey },
          query,
        });
        return recordAndReturn({ ok: Boolean(result?.ok), text: result?.text || '', sources: result?.sources || [], error: result?.error });
      }

      case 'conversation:new': {
        this.conversationHistory = [];
        this.sessionId = 'sess_' + crypto.randomBytes(6).toString('hex');
        this.broadcastEvent({ type: 'session-sync', source: 'mobile', history: [] });
        return recordAndReturn({ ok: true, sessionId: this.sessionId });
      }

      case 'voice:hangup': {
        const voice = this.getVoiceBetaManager();
        if (voice?.hangup) {
          await voice.hangup();
          return recordAndReturn({ ok: true, message: 'Voice session ended.' });
        }
        return recordAndReturn({ ok: false, status: 404, error: 'Voice manager unavailable.' });
      }

      case 'voice:turn':
      case 'chat': {
        if (!perms.aiExecution) return { ok: false, status: 403, error: 'AI execution permission is disabled.', code: 'FORBIDDEN' };
        const text = String(payload.text || '').trim();
        if (!text) return recordAndReturn({ ok: false, status: 400, error: 'Instruction text is required.' });
        const orchestrator = this.voiceMode === 'new' ? 'voice-beta' : 'classic-live';
        this.activeRemoteRequestId = requestId || ('rem_' + Date.now());
        this.agentState = 'thinking';
        this.broadcastEvent({ type: 'session:message', role: 'user', text, source: 'mobile', requestId: this.activeRemoteRequestId, deviceId: dev.id });
        emitEvent({ type: 'ai-thinking', requestId: this.activeRemoteRequestId, state: 'thinking', label: 'THINKING', mode: this.voiceMode, orchestrator });

        let reply = null;
        let activation = 'none';
        const win = this.getMainWindow();
        if (win && !win.isDestroyed()) {
          activation = 'desktop-window-wake';
          reply = await new Promise((resolve) => {
            let timer = null;
            const arm = (ms) => {
              if (timer) clearTimeout(timer);
              timer = setTimeout(() => {
                if (this.pendingPcWaiter?.resolve === onDone) this.pendingPcWaiter = null;
                resolve(null);
              }, ms);
            };
            const onDone = (res) => { if (timer) clearTimeout(timer); resolve(res); };
            this.pendingPcWaiter = { resolve: onDone, touch: () => arm(45000) };
            arm(45000);
            this.broadcastEvent({
              type: 'mobile:prompt',
              text,
              requestId: this.activeRemoteRequestId,
              wake: true,
              mode: this.voiceMode,
            });
          });
        } else if (!this.allowHeadlessFallback) {
          reply = { ok: false, status: 503, error: 'ARIAL Desktop is not open. Open ARIAL on your PC to run requests.', text: '' };
        }

        if (!reply) {
          if (win && !win.isDestroyed()) {
            console.log(JSON.stringify({ tag: 'Remote:Turn', requestId: this.activeRemoteRequestId, entryPoint: action, mode: this.voiceMode, orchestrator, activation, outcome: 'desktop-timeout' }));
            reply = { ok: false, status: 504, error: 'ARIAL Desktop agent did not respond in time. Check that your PC provider is configured and active.', text: '' };
          } else {
            activation = 'headless-fallback';
            reply = await this._runAiInstruction(text, payload.model, null, { allowPcTool: true });
          }
        }

        if (reply.ok && reply.text) {
          const stopMatch = reply.text.match(/^\s*\[STOP_PC_TASK\]\s*$/i);
          const taskMatch = reply.text.match(/\[RUN_PC_TASK:\s*([\s\S]+?)\]/i);
          const searchMatch = reply.text.match(/\[WEB_SEARCH:\s*([\s\S]+?)\]/i);
          const memMatch = reply.text.match(/\[SAVE_MEMORY:\s*([\s\S]+?)\]/i);
          if (stopMatch) {
            const comp = this.getComputerManager();
            const stopped = comp?.stop ? comp.stop() : { ok: false, error: 'Computer manager unavailable.' };
            reply = {
              ok: Boolean(stopped?.ok),
              text: stopped?.ok ? 'Stopped the active task on your PC.' : (stopped?.error || 'No active task was running on your PC.'),
              error: stopped?.ok ? '' : (stopped?.error || 'No active task running.'),
            };
          } else if (taskMatch) {
            const pcTask = taskMatch[1].trim();
            this.agentState = 'executing';
            const execEvt = { type: 'task-state', requestId: this.activeRemoteRequestId, state: 'executing', label: 'EXECUTING ON PC', task: pcTask };
            emitEvent(execEvt);
            this.broadcastEvent(execEvt);
            reply = await this._executePcTaskAndSummarize(pcTask);
          } else if (searchMatch) {
            const query = searchMatch[1].trim();
            const prov = this.getConfiguredProviders();
            const sr = await searchWithOwnKeys({
              keys: { gemini: prov.geminiKey, openrouter: prov.openrouterKey, anthropic: prov.anthropicKey },
              query,
            });
            reply = { ok: Boolean(sr?.ok), text: sr?.ok ? sr.text : (sr?.error || 'Web search failed on your PC.'), error: sr?.error || '' };
          } else if (memMatch) {
            const note = memMatch[1].trim();
            const mem = this.getFileMemoryService();
            const wr = mem?.store?.write ? mem.store.write(`/memories/remote-${Date.now()}.md`, note) : { ok: false };
            reply = {
              ok: Boolean(wr?.ok !== false && mem?.store?.write),
              text: mem?.store?.write && wr?.ok !== false ? 'Saved that to your ARIAL memory on your PC.' : 'Memory service is unavailable on your PC.',
              error: mem?.store?.write ? '' : 'FileMemoryService unavailable',
            };
          }
        }

        let streamed = null;
        if (reply.ok && reply.text) {
          this.conversationHistory.push(
            { id: this.activeRemoteRequestId + '_user', role: 'user', text, source: 'mobile', ts: Date.now() },
            { id: this.activeRemoteRequestId + '_model', role: 'model', text: reply.text, source: 'pc', ts: Date.now() }
          );
          if (this.conversationHistory.length > 24) this.conversationHistory = this.conversationHistory.slice(-24);
          streamed = await this._streamPcVoiceChunks(this.activeRemoteRequestId, reply.text);
        }
        console.log(JSON.stringify({ tag: 'Remote:Turn', requestId: this.activeRemoteRequestId, entryPoint: action, mode: this.voiceMode, orchestrator, activation, outcome: reply.ok ? 'completed' : 'failed', voiceSource: streamed?.voiceSource || 'none' }));
        this.agentState = 'listening';
        const respEvt = {
          type: 'ai-response',
          requestId: this.activeRemoteRequestId,
          message: reply.text,
          ok: reply.ok,
          error: reply.error,
          audioUrl: streamed?.firstAudioUrl || null,
          audioChunkCount: streamed?.count || 0,
          voiceName: streamed?.voiceName || this.getActiveCharacter()?.voiceName || 'Aoede',
          voiceSource: streamed?.voiceSource || 'pc-unavailable',
          timestamp: Date.now(),
        };
        emitEvent(respEvt);
        this.broadcastEvent({ type: 'session:message', role: 'model', text: reply.text || reply.error, source: 'pc', requestId: this.activeRemoteRequestId, ok: reply.ok });
        return recordAndReturn({ ...reply, audioUrl: respEvt.audioUrl, audioChunkCount: respEvt.audioChunkCount, voiceName: respEvt.voiceName, voiceSource: respEvt.voiceSource });
      }

      default:
        return { ok: false, status: 403, error: `Action '${action}' is not authorized for ARIAL Remote.`, code: 'FORBIDDEN' };
    }
  }

  async _streamPcVoiceChunks(requestId, text) {
    const chunks = splitSpeechChunks(text, 180, 320);
    if (chunks.length === 0) return null;
    let firstAudioUrl = null;
    let voiceName = this.getActiveCharacter()?.voiceName || 'Aoede';
    let voiceSource = 'pc-unavailable';
    let count = 0;

    for (let i = 0; i < chunks.length; i++) {
      const clip = await this._synthesizePcVoiceWav(chunks[i]);
      if (!clip?.audioUrl) continue;
      if (!firstAudioUrl) firstAudioUrl = clip.audioUrl;
      voiceName = clip.voiceName || voiceName;
      voiceSource = clip.voiceSource || voiceSource;
      count += 1;
      this.broadcastEvent({
        type: 'audio-chunk',
        requestId,
        seq: i,
        audioUrl: clip.audioUrl,
        voiceName,
        voiceSource,
        isLast: i === chunks.length - 1,
      });
    }
    return count > 0 ? { firstAudioUrl, count, voiceName, voiceSource } : null;
  }

  async _synthesizePcVoiceWav(text) {
    const profile = this.getVoiceProfile();
    const prov = this.getConfiguredProviders();
    const apiKey = profile?.geminiKey || prov?.geminiKey || '';
    const char = this.getActiveCharacter();
    const voiceName = profile?.voiceName || char?.voiceName || 'Aoede';
    const cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (!cleanText) return null;

    if (apiKey) {
      const preferredModels = [
        profile?.ttsModel,
        'gemini-2.5-flash-preview-tts',
        'gemini-2.5-flash-tts',
      ].filter(Boolean);

      for (const model of Array.from(new Set(preferredModels))) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              signal: controller.signal,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: cleanText }] }],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
                },
              }),
            }
          );
          if (!resp.ok) {
            console.warn(`[Remote:Voice] Gemini TTS (${model}) returned HTTP ${resp.status}`);
            continue;
          }
          const data = await resp.json();
          const inline = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
          if (!inline?.data) continue;
          const pcm = Buffer.from(inline.data, 'base64');
          if (pcm.length < 32) continue;
          const wav = inline.mimeType?.includes('wav') ? pcm : wrapPcmAsWav(pcm, 24000, 1, 16);
          const audioId = `${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.wav`;
          this.audioCache.set(audioId, { wav, expiresAt: Date.now() + 5 * 60 * 1000 });
          if (this.audioCache.size > 32) this.audioCache.delete(this.audioCache.keys().next().value);
          return { audioUrl: `/api/audio/${audioId}`, voiceName, voiceSource: `pc-${model}` };
        } catch (err) {
          console.warn(`[Remote:Voice] Gemini TTS (${model}) error:`, err.message);
        } finally {
          clearTimeout(timer);
        }
      }
    }

    if (process.platform === 'win32') {
      return this._synthesizeWindowsSapiWav(cleanText, voiceName);
    }
    return null;
  }

  _synthesizeWindowsSapiWav(cleanText, voiceName) {
    return new Promise((resolve) => {
      const tmpWav = path.join(os.tmpdir(), `arial_sapi_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.wav`);
      const gender = /charon|fenrir|orus|puck|jarvis|boyfriend|bro|mentor/i.test(String(voiceName || '')) ? 'Male' : 'Female';
      const b64Text = Buffer.from(cleanText, 'utf8').toString('base64');
      const psScript = [
        'Add-Type -AssemblyName System.Speech;',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;',
        `try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::${gender}) } catch {};`,
        `$s.SetOutputToWaveFile('${tmpWav.replace(/'/g, "''")}');`,
        `$txt = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64Text}'));`,
        '$s.Speak($txt);',
        '$s.Dispose();',
      ].join(' ');

      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { timeout: 15000 }, (err) => {
        try {
          if (err || !fs.existsSync(tmpWav)) {
            if (err) console.warn('[Remote:Voice] Windows SAPI synthesis failed:', err.message);
            return resolve(null);
          }
          const wav = fs.readFileSync(tmpWav);
          if (wav.length < 64) return resolve(null);
          const audioId = `${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.wav`;
          this.audioCache.set(audioId, { wav, expiresAt: Date.now() + 5 * 60 * 1000 });
          if (this.audioCache.size > 32) this.audioCache.delete(this.audioCache.keys().next().value);
          resolve({ audioUrl: `/api/audio/${audioId}`, voiceName: `${voiceName} (PC)`, voiceSource: 'pc-windows-sapi' });
        } catch {
          resolve(null);
        } finally {
          try { if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav); } catch { /* */ }
        }
      });
    });
  }

  async _executePcTaskAndSummarize(pcTask) {
    const comp = this.getComputerManager();
    const runFn = comp?.runTask || comp?.run;
    if (!runFn) return { ok: false, status: 503, error: 'PC automation is unavailable right now.', text: '' };
    const started = await runFn.call(comp, { task: pcTask, maxSteps: 30, source: 'remote' });
    if (!started || started.ok === false) {
      return { ok: false, status: 502, error: started?.error || 'Could not start the task on your PC.', text: '' };
    }
    if (comp?.waitFor && started.taskId) {
      const done = await comp.waitFor(started.taskId, 120000);
      if (!done) return { ok: true, text: `I started that on your PC: ${pcTask}. It is still running.` };
      if (done.status === 'error' || done.error) return { ok: false, status: 502, error: done.error || done.summary || 'The PC task failed.', text: '' };
      return { ok: true, text: done.summary || `Done on your PC: ${pcTask}.` };
    }
    return { ok: true, text: `Started on your PC: ${pcTask}.` };
  }

  async _runAiInstruction(text, requestedModel, media = null, opts = {}) {
    const prov = this.getConfiguredProviders();
    const activeChar = this.getActiveCharacter() || {};
    const charContext = activeChar.character && activeChar.character !== 'ARIAL'
      ? `Active Character: ${activeChar.character} (${activeChar.role || 'companion'}, voice: ${activeChar.voiceName || 'Aoede'}).`
      : '';
    let systemPrompt = applyIdentityGuard(charContext, {
      configuredProviders: prov.providers,
      activeModel: requestedModel || prov.activeModel || 'gemini-3.5-flash-lite',
    });
    systemPrompt += '\n\nVOICE RESPONSE STYLE: Keep spoken answers clear, concise, and natural without markdown formatting.';
    if (opts.allowPcTool) {
      systemPrompt += '\n\nPC EXECUTION RULE: If the user asks you to perform an action on their Windows PC, respond ONLY with:\n[RUN_PC_TASK: <clear step-by-step instruction>]\nIf the user asks to search the web, respond ONLY with:\n[WEB_SEARCH: <search query>]\nIf the user asks to save a memory/note, respond ONLY with:\n[SAVE_MEMORY: <concise note>]\nIf the user asks to stop the current PC task, respond ONLY with:\n[STOP_PC_TASK]\nOtherwise, answer directly.';
    }

    const history = this.conversationHistory.slice(-10);

    if (prov.geminiKey) {
      const primaryModel = requestedModel && requestedModel.startsWith('gemini')
        ? requestedModel
        : (prov.activeModel || 'gemini-3.5-flash-lite');
      const candidates = Array.from(new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite']));
      const parts = [{ text }];
      if (media?.imageBase64) {
        parts.push({ inlineData: { mimeType: media.mimeType || 'image/jpeg', data: media.imageBase64 } });
      }
      const contents = [
        ...history.map((h) => ({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] })),
        { role: 'user', parts },
      ];
      let lastErr = null;
      for (const model of candidates) {
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(prov.geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt }] }, contents }),
            }
          );
          const data = await resp.json();
          const out = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join('\n');
          if (resp.ok && out) return { ok: true, text: out, provider: 'gemini', model };
          const errMsg = data?.error?.message || `Gemini returned ${resp.status}`;
          lastErr = { ok: false, status: 502, error: errMsg, text: '' };
          if (!(resp.status === 404 || /no longer available|not found|not supported/i.test(errMsg))) return lastErr;
        } catch (err) {
          return { ok: false, status: 502, error: err.message, text: '' };
        }
      }
      return lastErr || { ok: false, status: 502, error: 'Gemini request failed.', text: '' };
    }

    const openAiCompatible = async (endpoint, apiKey, providerName, model) => {
      const userContent = media?.imageBase64
        ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: `data:${media.mimeType || 'image/jpeg'};base64,${media.imageBase64}` } }]
        : text;
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
      if (providerName === 'openrouter') headers['X-Title'] = 'ARIAL Remote';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }],
        }),
      });
      const data = await resp.json();
      const out = data?.choices?.[0]?.message?.content;
      if (resp.ok && out) return { ok: true, text: out, provider: providerName, model };
      return { ok: false, status: 502, error: data?.error?.message || `${providerName} returned ${resp.status}`, text: '' };
    };

    if (prov.nvidiaKey) {
      try { return await openAiCompatible('https://integrate.api.nvidia.com/v1/chat/completions', prov.nvidiaKey, 'nvidia', requestedModel || 'meta/llama-3.1-70b-instruct'); }
      catch (err) { return { ok: false, status: 502, error: err.message, text: '' }; }
    }
    if (prov.openrouterKey) {
      try { return await openAiCompatible('https://openrouter.ai/api/v1/chat/completions', prov.openrouterKey, 'openrouter', requestedModel || 'openai/gpt-4o-mini'); }
      catch (err) { return { ok: false, status: 502, error: err.message, text: '' }; }
    }
    if (prov.openaiKey) {
      try { return await openAiCompatible('https://api.openai.com/v1/chat/completions', prov.openaiKey, 'openai', requestedModel || 'gpt-4o-mini'); }
      catch (err) { return { ok: false, status: 502, error: err.message, text: '' }; }
    }
    if (prov.anthropicKey) {
      try {
        const model = requestedModel || 'claude-3-5-haiku-latest';
        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': prov.anthropicKey, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model, max_tokens: 1024, system: systemPrompt, messages: [{ role: 'user', content: text }] }),
        });
        const data = await resp.json();
        const out = data?.content?.map((c) => c.text).filter(Boolean).join('\n');
        if (resp.ok && out) return { ok: true, text: out, provider: 'anthropic', model };
        return { ok: false, status: 502, error: data?.error?.message || `Claude returned ${resp.status}`, text: '' };
      } catch (err) {
        return { ok: false, status: 502, error: err.message, text: '' };
      }
    }

    return { ok: false, status: 400, error: 'No AI provider API key is configured on the desktop.', text: '' };
  }
}

module.exports = {
  RemoteServer,
  DEFAULT_PERMISSIONS,
  PROTOCOL_VERSION,
  getLanAddresses,
  sha256,
  wrapPcmAsWav,
};
