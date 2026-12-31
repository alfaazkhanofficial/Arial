'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { toBase64Url, fromBase64Url, sha256Base64Url, computeSixDigitSas } = require('./identity');

const PAIRING_TTL_MS = 2 * 60 * 1000;

class PairingManager {
  constructor({ userDataDir, identityStore, remoteHost = 'http://127.0.0.1:8787' } = {}) {
    this.userDataDir = userDataDir;
    this.identityStore = identityStore;
    this.remoteHost = remoteHost.replace(/\/$/, '');
    this.statePath = path.join(userDataDir, 'remote_pairing_state.json');
    this.activeSession = null;
    this.state = this._loadState();
  }

  _loadState() {
    try {
      if (fs.existsSync(this.statePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
        return {
          allowRemoteAccess: Boolean(parsed.allowRemoteAccess),
          pcName: String(parsed.pcName || require('os').hostname()),
          devices: Array.isArray(parsed.devices) ? parsed.devices : [],
        };
      }
    } catch {}
    return { allowRemoteAccess: false, pcName: require('os').hostname(), devices: [] };
  }

  _saveState() {
    fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
    fs.writeFileSync(this.statePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  isRemoteEnabled() { return Boolean(this.state.allowRemoteAccess); }
  setRemoteEnabled(enabled) {
    this.state.allowRemoteAccess = Boolean(enabled);
    this._saveState();
    return this.state.allowRemoteAccess;
  }
  listDevices() { return this.state.devices.map((d) => ({ ...d })); }
  getDevice(deviceId) { return this.state.devices.find((d) => d.deviceId === deviceId) || null; }

  renameDevice(deviceId, name) {
    const dev = this.getDevice(deviceId);
    if (!dev) return false;
    dev.name = String(name || 'Phone').trim().slice(0, 64) || 'Phone';
    this._saveState();
    return true;
  }

  revokeDevice(deviceId) {
    const before = this.state.devices.length;
    this.state.devices = this.state.devices.filter((d) => d.deviceId !== deviceId);
    if (this.state.devices.length !== before) {
      this._saveState();
      return true;
    }
    return false;
  }

  touchDevice(deviceId) {
    const dev = this.getDevice(deviceId);
    if (dev) {
      dev.lastSeen = Date.now();
      this._saveState();
    }
  }

  createPairingSession({ force = false } = {}) {
    const id = this.identityStore.getOrCreate();
    if (!force && this.activeSession && !this.activeSession.used) {
      const hasPending = Boolean(this.activeSession.pendingRequest);
      const stillFresh =
        this.activeSession.qrUrl?.startsWith(this.remoteHost) &&
        Date.now() < this.activeSession.expiresAt - 30_000;
      if (hasPending || stillFresh) {
        return {
          pcId: id.pcId,
          pcKeyHash: id.pcKeyHash,
          qrUrl: this.activeSession.qrUrl,
          expiresAt: this.activeSession.expiresAt,
        };
      }
    }
    const secretBytes = crypto.randomBytes(32);
    const secretB64 = toBase64Url(secretBytes);
    const expiresAt = Date.now() + PAIRING_TTL_MS;
    const qrUrl = `${this.remoteHost}/pair#pc=${encodeURIComponent(id.pcId)}&s=${encodeURIComponent(secretB64)}&k=${encodeURIComponent(id.pcKeyHash)}`;
    this.activeSession = { secretBytes, secretB64, qrUrl, expiresAt, used: false, pendingRequest: null };
    return { pcId: id.pcId, pcKeyHash: id.pcKeyHash, qrUrl, expiresAt };
  }

  verifyPairRequest({ pcId, deviceId, publicKey, name, hmac }) {
    const id = this.identityStore.getOrCreate();
    if (!this.activeSession || this.activeSession.used || Date.now() > this.activeSession.expiresAt) {
      return { ok: false, error: 'pairing_expired' };
    }
    if (pcId !== id.pcId) return { ok: false, error: 'pc_id_mismatch' };
    if (sha256Base64Url(publicKey).slice(0, 22) !== deviceId) return { ok: false, error: 'device_id_mismatch' };

    const expectedHmac = toBase64Url(
      crypto.createHmac('sha256', this.activeSession.secretBytes).update(`${publicKey}||${pcId}`).digest()
    );
    const a = fromBase64Url(expectedHmac);
    const b = fromBase64Url(hmac);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, error: 'invalid_hmac' };

    const sasCode = computeSixDigitSas(id.pcKeyHash, sha256Base64Url(publicKey));
    this.activeSession.pendingRequest = { deviceId, publicKey, name: String(name || 'Phone').slice(0, 64), sasCode };
    return { ok: true, sasCode, deviceId, name: this.activeSession.pendingRequest.name };
  }

  resolvePairing(approved) {
    if (!this.activeSession || !this.activeSession.pendingRequest || this.activeSession.used) {
      return { ok: false, error: 'no_pending_pairing' };
    }
    this.activeSession.used = true;
    const req = this.activeSession.pendingRequest;
    this.activeSession.pendingRequest = null;
    if (!approved) return { ok: true, approved: false, deviceId: req.deviceId };

    const existing = this.getDevice(req.deviceId);
    const now = Date.now();
    if (existing) {
      existing.publicKey = req.publicKey;
      existing.name = req.name;
      existing.lastSeen = now;
    } else {
      this.state.devices.push({ deviceId: req.deviceId, publicKey: req.publicKey, name: req.name, pairedAt: now, lastSeen: now });
    }
    this.state.allowRemoteAccess = true;
    this._saveState();
    return { ok: true, approved: true, deviceId: req.deviceId, publicKey: req.publicKey, name: req.name };
  }
}

module.exports = { PairingManager, PAIRING_TTL_MS };
