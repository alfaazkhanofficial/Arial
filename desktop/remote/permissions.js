'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const RISK_CLASSES = Object.freeze({ READ: 'read', NORMAL: 'normal', SENSITIVE: 'sensitive', DESTRUCTIVE: 'destructive', BLOCKED: 'blocked' });
const ACTION_CLASSIFICATION = new Map([
  ['question', RISK_CLASSES.READ], ['weather', RISK_CLASSES.READ], ['note.lookup', RISK_CLASSES.READ], ['history.list', RISK_CLASSES.READ],
  ['open_app', RISK_CLASSES.NORMAL], ['play_music', RISK_CLASSES.NORMAL], ['note.create', RISK_CLASSES.NORMAL],
  ['send_message', RISK_CLASSES.SENSITIVE], ['move_file', RISK_CLASSES.SENSITIVE], ['overwrite_file', RISK_CLASSES.SENSITIVE], ['screenshot', RISK_CLASSES.SENSITIVE], ['install', RISK_CLASSES.SENSITIVE],
  ['delete_file', RISK_CLASSES.DESTRUCTIVE], ['shutdown', RISK_CLASSES.DESTRUCTIVE], ['run_shell', RISK_CLASSES.DESTRUCTIVE],
  ['remote.security_settings', RISK_CLASSES.BLOCKED],
]);

const ALL_PERMISSION_SCOPES = Object.freeze([
  'chat.send', 'chat.read', 'attachment.upload', 'camera.share',
  'memory.read', 'memory.write', 'computer.observe', 'computer.control',
  'schedule.manage', 'task.cancel',
]);
const DEFAULT_DEVICE_SCOPES = Object.freeze([
  'chat.send', 'chat.read', 'attachment.upload', 'camera.share',
  'memory.read', 'memory.write', 'schedule.manage', 'task.cancel',
]);

class RemotePermissionGate {
  constructor({ userDataDir, isFaceLocked = () => false } = {}) {
    this.auditLogPath = userDataDir ? path.join(userDataDir, 'remote_audit.jsonl') : null;
    this.scopesPath = userDataDir ? path.join(userDataDir, 'remote_device_scopes.json') : null;
    this.isFaceLocked = isFaceLocked;
    this.pending = new Map();
    this.deviceScopes = new Map();
    this._loadScopes();
  }
  _loadScopes() {
    try {
      if (!this.scopesPath || !fs.existsSync(this.scopesPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.scopesPath, 'utf8'));
      for (const [k, v] of Object.entries(parsed || {})) {
        if (Array.isArray(v)) this.deviceScopes.set(k, new Set(v));
      }
    } catch {}
  }
  _saveScopes() {
    if (!this.scopesPath) return;
    try {
      fs.mkdirSync(path.dirname(this.scopesPath), { recursive: true });
      const obj = {};
      for (const [k, v] of this.deviceScopes.entries()) obj[k] = [...v];
      fs.writeFileSync(this.scopesPath, JSON.stringify(obj, null, 2), 'utf8');
    } catch {}
  }
  getDeviceScopes(deviceId) {
    const set = this.deviceScopes.get(deviceId);
    return set ? [...set] : [...DEFAULT_DEVICE_SCOPES];
  }
  setDeviceScopes(deviceId, scopes = []) {
    const allowed = new Set((Array.isArray(scopes) ? scopes : []).filter((s) => ALL_PERMISSION_SCOPES.includes(s)));
    this.deviceScopes.set(deviceId, allowed);
    this._saveScopes();
    return [...allowed];
  }
  hasScope(deviceId, scope) {
    if (!scope) return true;
    const set = this.deviceScopes.get(deviceId);
    return set ? set.has(scope) : DEFAULT_DEVICE_SCOPES.includes(scope);
  }
  classifyAction(action) { return ACTION_CLASSIFICATION.get(String(action || '').toLowerCase()) || RISK_CLASSES.SENSITIVE; }
  evaluate({ deviceId, action, scope = null, target = '' }) {
    if (this.isFaceLocked()) {
      this.logAudit({ deviceId, action, result: 'blocked_facelock' });
      return { allowed: false, needsConfirm: false, reason: 'Unlock ARIAL on your PC' };
    }
    if (scope && !this.hasScope(deviceId, scope)) {
      this.logAudit({ deviceId, action, result: `scope_denied:${scope}` });
      return { allowed: false, needsConfirm: false, reason: `Device lacks permission scope: ${scope}` };
    }
    const risk = this.classifyAction(action);
    if (risk === RISK_CLASSES.BLOCKED) return { allowed: false, needsConfirm: false, reason: 'Blocked over Remote' };
    if (risk === RISK_CLASSES.READ || risk === RISK_CLASSES.NORMAL) {
      this.logAudit({ deviceId, action, result: 'allowed' });
      return { allowed: true, needsConfirm: false, risk };
    }
    return { allowed: false, needsConfirm: true, risk, target: String(target || '').slice(0, 260) };
  }
  createConfirmation({ deviceId, action, target, risk, ttlMs = 60_000 }) {
    const confirmId = crypto.randomUUID();
    const expiresAt = Date.now() + ttlMs;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending.has(confirmId)) {
          this.pending.delete(confirmId);
          this.logAudit({ deviceId, action, result: 'confirm_timeout' });
          resolve({ approved: false, reason: 'timeout' });
        }
      }, ttlMs);
      if (timer.unref) timer.unref();
      this.pending.set(confirmId, {
        confirmId, deviceId, action, target, risk, expiresAt,
        resolve: (approved, reason) => {
          clearTimeout(timer);
          this.pending.delete(confirmId);
          this.logAudit({ deviceId, action, result: approved ? 'confirmed' : (reason || 'denied') });
          resolve({ approved: Boolean(approved), reason: reason || (approved ? 'approved' : 'denied') });
        },
      });
      try {
        this.onConfirmCreated?.({ confirmId, deviceId, action, target, risk, expiresAt });
      } catch {}
    });
  }
  resolveConfirmation(confirmId, approved, { spokenOnly = false } = {}) {
    const entry = this.pending.get(confirmId);
    if (!entry || spokenOnly) return false;
    if (Date.now() > entry.expiresAt) { entry.resolve(false, 'expired'); return false; }
    entry.resolve(Boolean(approved), approved ? 'approved' : 'denied');
    return true;
  }
  denyAllForDevice(deviceId) {
    for (const entry of this.pending.values()) if (entry.deviceId === deviceId) entry.resolve(false, 'disconnected');
  }
  logAudit({ deviceId, action, result }) {
    if (!this.auditLogPath) return;
    try {
      fs.mkdirSync(path.dirname(this.auditLogPath), { recursive: true });
      fs.appendFileSync(this.auditLogPath, `${JSON.stringify({ deviceId: String(deviceId || ''), ts: Date.now(), action: String(action || ''), result: String(result || '') })}\n`, 'utf8');
    } catch {}
  }
}

module.exports = { RISK_CLASSES, ALL_PERMISSION_SCOPES, DEFAULT_DEVICE_SCOPES, RemotePermissionGate };
