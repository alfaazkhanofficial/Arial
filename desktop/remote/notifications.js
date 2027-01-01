'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const NOTIFICATION_TYPES = Object.freeze([
  'task_finished',
  'task_failed',
  'approval_needed',
  'reminder',
  'pc_alert',
]);

const DEFAULT_TYPES_MAP = Object.freeze({
  task_finished: true,
  task_failed: true,
  approval_needed: true,
  reminder: true,
  pc_alert: true,
});

const MAX_QUEUE = 100;
const MAX_RECENT = 40;
const MAX_SEEN = 500;

/**
 * DesktopNotificationManager
 *
 * Produces closed-app push events from real PC events and sends them over the
 * authenticated Cloudflare relay WebSocket (`notify.emit`) with a persistent
 * disk-backed retry queue for offline / reconnect resilience.
 */
class DesktopNotificationManager {
  constructor({ userDataDir, relay, pairing, onStateChange = () => {} } = {}) {
    this.userDataDir = userDataDir;
    this.filePath = userDataDir ? path.join(userDataDir, 'pc_notifications.json') : null;
    this.relay = relay;
    this.pairing = pairing;
    this.onStateChange = onStateChange;

    this.state = this._load();
    this.seenSet = new Set(this.state.seenIds || []);
    this.inflight = new Set();
    this._retryTimer = null;
    this._retryAttempt = 0;

    if (this.relay && typeof this.relay.on === 'function') {
      this.relay.on('status', (st) => {
        if (st?.connected) {
          this._retryAttempt = 0;
          this.flush();
        }
        this._emitState();
      });
      this.relay.on('notify-ack', (ack) => {
        if (ack?.eventId) this.handleAck(ack);
      });
    }
  }

  _load() {
    const fallback = {
      enabled: true,
      types: { ...DEFAULT_TYPES_MAP },
      queue: [],
      recent: [],
      seenIds: [],
    };
    try {
      if (!this.filePath || !fs.existsSync(this.filePath)) return fallback;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      const types = { ...DEFAULT_TYPES_MAP };
      if (parsed?.types && typeof parsed.types === 'object') {
        for (const k of NOTIFICATION_TYPES) {
          if (typeof parsed.types[k] === 'boolean') types[k] = parsed.types[k];
        }
      }
      return {
        enabled: typeof parsed?.enabled === 'boolean' ? parsed.enabled : true,
        types,
        queue: Array.isArray(parsed?.queue) ? parsed.queue.slice(0, MAX_QUEUE) : [],
        recent: Array.isArray(parsed?.recent) ? parsed.recent.slice(0, MAX_RECENT) : [],
        seenIds: Array.isArray(parsed?.seenIds) ? parsed.seenIds.slice(-MAX_SEEN) : [],
      };
    } catch {
      return fallback;
    }
  }

  _save() {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      const payload = {
        enabled: this.state.enabled,
        types: this.state.types,
        queue: this.state.queue.slice(0, MAX_QUEUE),
        recent: this.state.recent.slice(0, MAX_RECENT),
        seenIds: Array.from(this.seenSet).slice(-MAX_SEEN),
      };
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch {}
  }

  _emitState() {
    try {
      this.onStateChange(this.getUiState());
    } catch {}
  }

  getUiState() {
    return {
      enabled: Boolean(this.state.enabled),
      types: { ...this.state.types },
      queueLength: this.state.queue.length,
      relayConnected: Boolean(this.relay?.connected),
      remoteEnabled: Boolean(this.pairing?.isRemoteEnabled?.()),
      pairedDevicesCount: (this.pairing?.listDevices?.() || []).length,
      recent: [...this.state.recent],
    };
  }

  setPreferences(patch = {}) {
    if (typeof patch.enabled === 'boolean') {
      this.state.enabled = patch.enabled;
    }
    if (patch.types && typeof patch.types === 'object') {
      for (const k of NOTIFICATION_TYPES) {
        if (typeof patch.types[k] === 'boolean') {
          this.state.types[k] = patch.types[k];
        }
      }
    }
    this._save();
    this._emitState();
    return this.getUiState();
  }

  _recordSeen(eventId) {
    this.seenSet.add(eventId);
    if (this.seenSet.size > MAX_SEEN) {
      const oldest = this.seenSet.values().next().value;
      if (oldest) this.seenSet.delete(oldest);
    }
  }

  enqueueEvent({
    eventId = '',
    eventType = 'pc_alert',
    title = 'ARIAL',
    body = '',
    route = '/?page=notifications',
    tag = '',
    urgent = false,
    metadata = {},
    bypassToggle = false,
  } = {}) {
    const cleanType = NOTIFICATION_TYPES.includes(eventType) ? eventType : 'pc_alert';
    if (!bypassToggle) {
      if (!this.state.enabled || !this.state.types[cleanType]) {
        return { ok: true, skipped: true, reason: 'disabled_on_pc' };
      }
    }
    if (this.pairing && !this.pairing.isRemoteEnabled()) {
      return { ok: true, skipped: true, reason: 'remote_disabled' };
    }
    if (this.pairing && (this.pairing.listDevices?.() || []).length === 0) {
      return { ok: true, skipped: true, reason: 'no_paired_devices' };
    }

    const id = String(eventId || `${cleanType}:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`).slice(0, 140);
    if (this.seenSet.has(id) || this.state.queue.some((q) => q.eventId === id)) {
      return { ok: true, duplicate: true, eventId: id };
    }
    this._recordSeen(id);

    const item = {
      eventId: id,
      eventType: cleanType,
      title: String(title || 'ARIAL').slice(0, 120),
      body: String(body || '').slice(0, 500),
      route: String(route || '/?page=notifications').slice(0, 240),
      tag: String(tag || id).slice(0, 64),
      urgent: Boolean(urgent || cleanType === 'approval_needed' || cleanType === 'task_failed'),
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      createdAt: Date.now(),
      attempts: 0,
    };

    this.state.queue.push(item);
    if (this.state.queue.length > MAX_QUEUE) {
      this.state.queue = this.state.queue.slice(-MAX_QUEUE);
    }
    this._save();
    this.flush();
    this._emitState();
    return { ok: true, queued: true, eventId: id };
  }

  flush() {
    if (this._retryTimer) {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
    }
    if (!this.state.queue.length) return 0;

    if (!this.relay?.connected) {
      this._scheduleRetry();
      return 0;
    }

    let sent = 0;
    for (const item of this.state.queue) {
      if (this.inflight.has(item.eventId)) continue;
      const ok = this.relay.send({
        type: 'notify.emit',
        eventId: item.eventId,
        eventType: item.eventType,
        title: item.title,
        body: item.body,
        tag: item.tag,
        route: item.route,
        urgent: item.urgent,
        metadata: item.metadata,
      });
      if (ok) {
        item.attempts += 1;
        this.inflight.add(item.eventId);
        sent += 1;
      }
    }

    if (this.state.queue.length > 0) {
      this._scheduleRetry();
    }
    return sent;
  }

  _scheduleRetry() {
    if (this._retryTimer || !this.state.queue.length) return;
    const delayMs = Math.min(60_000, 5000 * Math.pow(2, Math.min(this._retryAttempt, 3)));
    this._retryAttempt += 1;
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null;
      // Clear stale inflight flags so unacknowledged items can be retried
      this.inflight.clear();
      this.flush();
    }, delayMs);
    this._retryTimer.unref?.();
  }

  handleAck(ack) {
    const id = String(ack?.eventId || '');
    if (!id) return;
    this.inflight.delete(id);
    const idx = this.state.queue.findIndex((q) => q.eventId === id);
    if (idx === -1) return;
    const [item] = this.state.queue.splice(idx, 1);
    this.state.recent.unshift({
      eventId: item.eventId,
      eventType: item.eventType,
      title: item.title,
      body: item.body,
      createdAt: item.createdAt,
      acknowledgedAt: Date.now(),
      deliveredCount: Number(ack.deliveredCount || 0),
      duplicate: Boolean(ack.duplicate),
    });
    this.state.recent = this.state.recent.slice(0, MAX_RECENT);
    this._retryAttempt = 0;
    this._save();
    this._emitState();
  }

  sendTestNotification() {
    if (!this.pairing?.isRemoteEnabled?.()) {
      return { ok: false, error: 'Enable ARIAL Remote first.' };
    }
    if ((this.pairing?.listDevices?.() || []).length === 0) {
      return { ok: false, error: 'Pair at least one phone first.' };
    }
    const res = this.enqueueEvent({
      eventId: `pc-test:${Date.now()}`,
      eventType: 'pc_alert',
      title: 'ARIAL PC Test Alert',
      body: 'Desktop to phone closed-app push notifications are working.',
      route: '/?page=notifications',
      tag: 'arial-pc-test',
      urgent: false,
      bypassToggle: true,
    });
    return {
      ...res,
      relayConnected: Boolean(this.relay?.connected),
    };
  }

  stop() {
    if (this._retryTimer) {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
    }
    this._save();
  }
}

module.exports = {
  DesktopNotificationManager,
  NOTIFICATION_TYPES,
  DEFAULT_TYPES_MAP,
};
