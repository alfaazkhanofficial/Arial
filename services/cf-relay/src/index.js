import { DurableObject } from 'cloudflare:workers';
import { sendWebPush } from './webpush.js';
import {
  DEFAULT_EVENT_TYPES,
  computeNextReminderDue,
  fromBase64Url,
  hiddenPreviewText,
  isInQuietHours,
  normalizePrefsRow,
  parseHhMmToMinutes,
  sha256Base64Url,
  toBase64Url,
  verifyEcdsa,
} from './push-helpers.js';

const FREE_STUN_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
];

const MAX_PAIR_ATTEMPTS = 5;
const MAX_PLAIN_SIGNAL_BYTES = 64 * 1024;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-ARIAL-PC-ID, X-ARIAL-Device-ID, X-ARIAL-Timestamp, X-ARIAL-Signature',
};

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
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id TEXT PRIMARY KEY,
        pc_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS push_preferences (
        device_id TEXT PRIMARY KEY,
        pc_id TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        previews INTEGER NOT NULL DEFAULT 0,
        types_json TEXT NOT NULL,
        quiet_enabled INTEGER NOT NULL DEFAULT 0,
        quiet_start TEXT NOT NULL DEFAULT '22:00',
        quiet_end TEXT NOT NULL DEFAULT '07:00',
        tz_offset_min INTEGER NOT NULL DEFAULT 0,
        urgent_override INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS notifications (
        event_id TEXT PRIMARY KEY,
        pc_id TEXT NOT NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        tag TEXT,
        route TEXT NOT NULL,
        urgent INTEGER NOT NULL DEFAULT 0,
        metadata_json TEXT,
        created_at INTEGER NOT NULL,
        delivered_count INTEGER NOT NULL DEFAULT 0,
        read_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        pc_id TEXT NOT NULL,
        device_id TEXT,
        title TEXT NOT NULL,
        body TEXT,
        due_at INTEGER NOT NULL,
        schedule TEXT NOT NULL DEFAULT 'once',
        run_time TEXT,
        weekday INTEGER,
        tz_offset_min INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        last_fired_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    this.usedNonces = new Map();
    this.rateBuckets = new Map();
  }

  _send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {}
  }

  _checkRateLimit(key, limit, windowMs) {
    const now = Date.now();
    let bucket = this.rateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      this.rateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    return bucket.count <= limit;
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

  _broadcastToOnlinePhones(pcId, obj, targetDeviceId = null) {
    for (const sock of this.ctx.getWebSockets()) {
      const om = sock.deserializeAttachment();
      if (om && om.authenticated && om.pcId === pcId && om.role === 'phone') {
        if (targetDeviceId && om.deviceId !== targetDeviceId) continue;
        this._send(sock, obj);
      }
    }
  }

  async _authenticateHttp(request, url) {
    const pcId = String(request.headers.get('X-ARIAL-PC-ID') || '').trim();
    const deviceId = String(request.headers.get('X-ARIAL-Device-ID') || '').trim();
    const tsRaw = String(request.headers.get('X-ARIAL-Timestamp') || '').trim();
    const sig = String(request.headers.get('X-ARIAL-Signature') || '').trim();
    if (!pcId || !deviceId || !tsRaw || !sig) {
      return { ok: false, status: 401, error: 'missing_auth_headers' };
    }
    const ts = Number(tsRaw);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60_000) {
      return { ok: false, status: 401, error: 'expired_timestamp' };
    }
    if (!this._checkRateLimit(`http:${deviceId}`, 90, 60_000)) {
      return { ok: false, status: 429, error: 'rate_limited' };
    }

    let pubKey = null;
    if (deviceId === 'pc') {
      const row = this.sql.exec('SELECT public_key FROM pc_identity WHERE pc_id = ?', pcId).toArray()[0];
      pubKey = row?.public_key || null;
    } else {
      const dev = this.sql
        .exec('SELECT public_key, revoked FROM devices WHERE device_id = ? AND pc_id = ?', deviceId, pcId)
        .toArray()[0];
      if (!dev) return { ok: false, status: 401, error: 'unpaired_device' };
      if (Number(dev.revoked)) return { ok: false, status: 403, error: 'device_revoked' };
      pubKey = dev.public_key;
    }

    const canonical = `${request.method.toUpperCase()}:${url.pathname}:${pcId}:${deviceId}:${tsRaw}`;
    if (!pubKey || !(await verifyEcdsa(pubKey, canonical, sig))) {
      return { ok: false, status: 401, error: 'invalid_signature' };
    }

    this.sql.exec('UPDATE devices SET last_seen = ? WHERE device_id = ? AND pc_id = ?', Date.now(), deviceId, pcId);
    return { ok: true, pcId, deviceId };
  }

  async _armNextReminderAlarm() {
    const nextRow = this.sql
      .exec("SELECT MIN(due_at) AS next_due FROM reminders WHERE status = 'active'")
      .toArray()[0];
    const nextDue = Number(nextRow?.next_due || 0);
    if (nextDue > 0) {
      await this.ctx.storage.setAlarm(Math.max(Date.now() + 250, nextDue));
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  async _dispatchNotification({
    pcId,
    eventId,
    type,
    title,
    body,
    tag = '',
    route = '/?page=notifications',
    urgent = false,
    metadata = {},
    targetDeviceId = null,
    bypassPreferences = false,
  }) {
    const cleanId = String(eventId || '').trim().slice(0, 140);
    if (!cleanId) return { ok: false, error: 'missing_event_id' };

    const existing = this.sql.exec('SELECT event_id FROM notifications WHERE event_id = ?', cleanId).toArray();
    if (existing.length > 0) {
      return { ok: true, duplicate: true, eventId: cleanId, deliveredCount: 0 };
    }

    const cleanType = Object.hasOwn(DEFAULT_EVENT_TYPES, type) ? type : 'pc_alert';
    const cleanTitle = String(title || 'ARIAL').slice(0, 120);
    const cleanBody = String(body || '').slice(0, 500);
    const cleanTag = String(tag || cleanId).slice(0, 64);
    const cleanRoute = String(route || '/?page=notifications').slice(0, 240);
    const isUrgent = Boolean(urgent || cleanType === 'approval_needed' || cleanType === 'task_failed');
    const createdAt = Date.now();

    this.sql.exec(
      `INSERT INTO notifications (event_id, pc_id, type, title, body, tag, route, urgent, metadata_json, created_at, delivered_count, read_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)`,
      cleanId,
      pcId,
      cleanType,
      cleanTitle,
      cleanBody,
      cleanTag,
      cleanRoute,
      isUrgent ? 1 : 0,
      JSON.stringify(metadata || {}),
      createdAt
    );

    // Prune older stored history beyond 200 entries per PC
    this.sql.exec(
      `DELETE FROM notifications WHERE pc_id = ? AND event_id NOT IN (
         SELECT event_id FROM notifications WHERE pc_id = ? ORDER BY created_at DESC LIMIT 200
       )`,
      pcId,
      pcId
    );

    const subs = targetDeviceId
      ? this.sql.exec(
          `SELECT s.* FROM push_subscriptions s
           JOIN devices d ON d.device_id = s.device_id AND d.pc_id = s.pc_id
           WHERE s.pc_id = ? AND s.device_id = ? AND d.revoked = 0`,
          pcId,
          targetDeviceId
        ).toArray()
      : this.sql.exec(
          `SELECT s.* FROM push_subscriptions s
           JOIN devices d ON d.device_id = s.device_id AND d.pc_id = s.pc_id
           WHERE s.pc_id = ? AND d.revoked = 0`,
          pcId
        ).toArray();

    let deliveredCount = 0;
    let skippedByPrefs = 0;
    let skippedQuietHours = 0;
    let vapidMissing = false;
    const errors = [];

    for (const sub of subs) {
      const prefRow = this.sql
        .exec('SELECT * FROM push_preferences WHERE device_id = ? AND pc_id = ?', sub.device_id, pcId)
        .toArray()[0];
      const prefs = normalizePrefsRow(prefRow, sub.device_id, pcId);

      if (!bypassPreferences) {
        if (!prefs.enabled || !prefs.types[cleanType]) {
          skippedByPrefs += 1;
          continue;
        }
        if (isInQuietHours(createdAt, prefs.quietHours) && !(isUrgent && prefs.quietHours.urgentOverride)) {
          skippedQuietHours += 1;
          continue;
        }
      }

      if (!this.env.VAPID_PUBLIC_KEY || !this.env.VAPID_PRIVATE_KEY) {
        vapidMissing = true;
        continue;
      }

      const pushPayload = {
        eventId: cleanId,
        type: cleanType,
        title: prefs.previews ? cleanTitle : 'ARIAL',
        body: prefs.previews ? cleanBody : hiddenPreviewText(cleanType),
        tag: cleanTag,
        route: cleanRoute,
        urgent: isUrgent,
        ts: createdAt,
      };

      try {
        const res = await sendWebPush({
          subscription: { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
          payload: pushPayload,
          vapidPublicKey: this.env.VAPID_PUBLIC_KEY,
          vapidPrivateKey: this.env.VAPID_PRIVATE_KEY,
          vapidSubject: this.env.VAPID_SUBJECT || 'mailto:notifications@arial-remote.local',
          urgency: isUrgent ? 'high' : 'normal',
          topic: cleanTag,
        });
        if (res.ok) {
          deliveredCount += 1;
        } else if (res.gone) {
          this.sql.exec('DELETE FROM push_subscriptions WHERE id = ?', sub.id);
        } else if (res.error) {
          errors.push(res.error);
        }
      } catch (err) {
        errors.push(err?.message || 'push_send_failed');
      }
    }

    if (deliveredCount > 0) {
      this.sql.exec('UPDATE notifications SET delivered_count = ? WHERE event_id = ?', deliveredCount, cleanId);
    }

    this._broadcastToOnlinePhones(
      pcId,
      {
        type: 'notify.received',
        notification: {
          eventId: cleanId,
          type: cleanType,
          title: cleanTitle,
          body: cleanBody,
          tag: cleanTag,
          route: cleanRoute,
          urgent: isUrgent,
          metadata,
          createdAt,
          readAt: null,
        },
      },
      targetDeviceId
    );

    return {
      ok: true,
      duplicate: false,
      eventId: cleanId,
      subscriptionCount: subs.length,
      deliveredCount,
      skippedByPrefs,
      skippedQuietHours,
      vapidMissing,
      errors,
    };
  }

  async alarm() {
    const now = Date.now();
    const due = this.sql
      .exec("SELECT * FROM reminders WHERE status = 'active' AND due_at <= ? ORDER BY due_at ASC", now)
      .toArray();

    for (const r of due) {
      const eventId = `rem:${r.id}:${r.due_at}`;
      await this._dispatchNotification({
        pcId: r.pc_id,
        eventId,
        type: 'reminder',
        title: r.title || 'ARIAL Reminder',
        body: r.body || 'Scheduled reminder',
        tag: `reminder-${r.id}`,
        route: '/?page=routines',
        urgent: false,
        metadata: { reminderId: r.id, schedule: r.schedule },
      });

      const nextDue = computeNextReminderDue(r, now);
      if (nextDue) {
        this.sql.exec(
          'UPDATE reminders SET due_at = ?, last_fired_at = ?, updated_at = ? WHERE id = ?',
          nextDue,
          now,
          now,
          r.id
        );
      } else {
        this.sql.exec(
          "UPDATE reminders SET status = 'fired', last_fired_at = ?, updated_at = ? WHERE id = ?",
          now,
          now,
          r.id
        );
      }
    }

    await this._armNextReminderAlarm();
  }

  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);

    // -------------------------------------------------------------------------
    // Authenticated Push, Preferences, Notifications & Reminders APIs
    // -------------------------------------------------------------------------
    if (url.pathname.startsWith('/api/')) {
      const auth = await this._authenticateHttp(request, url);
      if (!auth.ok) return jsonResponse({ ok: false, error: auth.error }, auth.status);
      const { pcId, deviceId } = auth;

      if (url.pathname === '/api/push/subscriptions' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const endpoint = String(body.endpoint || '').trim();
        const p256dh = String(body?.keys?.p256dh || '').trim();
        const authSecret = String(body?.keys?.auth || '').trim();
        if (!endpoint.startsWith('https://') || endpoint.length > 2048 || !p256dh || !authSecret) {
          return jsonResponse({ ok: false, error: 'invalid_subscription' }, 400);
        }
        const now = Date.now();
        const id = await sha256Base64Url(`${deviceId}:${endpoint}`);
        this.sql.exec(
          `INSERT INTO push_subscriptions (id, pc_id, device_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(endpoint) DO UPDATE SET
             pc_id = excluded.pc_id,
             device_id = excluded.device_id,
             p256dh = excluded.p256dh,
             auth = excluded.auth,
             user_agent = excluded.user_agent,
             updated_at = excluded.updated_at`,
          id,
          pcId,
          deviceId,
          endpoint,
          p256dh,
          authSecret,
          String(request.headers.get('User-Agent') || '').slice(0, 200),
          now,
          now
        );
        return jsonResponse({ ok: true, id, deviceId });
      }

      if (url.pathname === '/api/push/subscriptions' && request.method === 'DELETE') {
        const body = await request.json().catch(() => ({}));
        const endpoint = String(body?.endpoint || '').trim();
        if (endpoint) {
          this.sql.exec('DELETE FROM push_subscriptions WHERE pc_id = ? AND device_id = ? AND endpoint = ?', pcId, deviceId, endpoint);
        } else {
          this.sql.exec('DELETE FROM push_subscriptions WHERE pc_id = ? AND device_id = ?', pcId, deviceId);
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/api/push/preferences' && request.method === 'GET') {
        const prefRow = this.sql
          .exec('SELECT * FROM push_preferences WHERE device_id = ? AND pc_id = ?', deviceId, pcId)
          .toArray()[0];
        const subCount = this.sql
          .exec('SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE device_id = ? AND pc_id = ?', deviceId, pcId)
          .toArray()[0]?.cnt || 0;
        return jsonResponse({
          ok: true,
          publicKey: String(this.env.VAPID_PUBLIC_KEY || '').trim(),
          vapidConfigured: Boolean(String(this.env.VAPID_PUBLIC_KEY || '').trim() && String(this.env.VAPID_PRIVATE_KEY || '').trim()),
          subscribed: Number(subCount) > 0,
          subscriptionCount: Number(subCount),
          preferences: normalizePrefsRow(prefRow, deviceId, pcId),
        });
      }

      if (url.pathname === '/api/push/preferences' && request.method === 'PUT') {
        const body = await request.json().catch(() => ({}));
        const curRow = this.sql
          .exec('SELECT * FROM push_preferences WHERE device_id = ? AND pc_id = ?', deviceId, pcId)
          .toArray()[0];
        const cur = normalizePrefsRow(curRow, deviceId, pcId);
        const nextTypes = { ...cur.types };
        if (body.types && typeof body.types === 'object') {
          for (const k of Object.keys(DEFAULT_EVENT_TYPES)) {
            if (typeof body.types[k] === 'boolean') nextTypes[k] = body.types[k];
          }
        }
        const qh = body.quietHours && typeof body.quietHours === 'object' ? body.quietHours : {};
        const enabled = typeof body.enabled === 'boolean' ? (body.enabled ? 1 : 0) : (cur.enabled ? 1 : 0);
        const previews = typeof body.previews === 'boolean' ? (body.previews ? 1 : 0) : (cur.previews ? 1 : 0);
        const qEnabled = typeof qh.enabled === 'boolean' ? (qh.enabled ? 1 : 0) : (cur.quietHours.enabled ? 1 : 0);
        const qStart = /^\d{1,2}:\d{2}$/.test(String(qh.start || '')) ? String(qh.start) : cur.quietHours.start;
        const qEnd = /^\d{1,2}:\d{2}$/.test(String(qh.end || '')) ? String(qh.end) : cur.quietHours.end;
        const tzOffset = Number.isFinite(Number(qh.tzOffsetMin)) ? Math.max(-840, Math.min(840, Number(qh.tzOffsetMin))) : cur.quietHours.tzOffsetMin;
        const urgentOverride = typeof qh.urgentOverride === 'boolean' ? (qh.urgentOverride ? 1 : 0) : (cur.quietHours.urgentOverride ? 1 : 0);
        const now = Date.now();

        this.sql.exec(
          `INSERT INTO push_preferences (device_id, pc_id, enabled, previews, types_json, quiet_enabled, quiet_start, quiet_end, tz_offset_min, urgent_override, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(device_id) DO UPDATE SET
             pc_id = excluded.pc_id,
             enabled = excluded.enabled,
             previews = excluded.previews,
             types_json = excluded.types_json,
             quiet_enabled = excluded.quiet_enabled,
             quiet_start = excluded.quiet_start,
             quiet_end = excluded.quiet_end,
             tz_offset_min = excluded.tz_offset_min,
             urgent_override = excluded.urgent_override,
             updated_at = excluded.updated_at`,
          deviceId,
          pcId,
          enabled,
          previews,
          JSON.stringify(nextTypes),
          qEnabled,
          qStart,
          qEnd,
          tzOffset,
          urgentOverride,
          now
        );
        const updatedRow = this.sql
          .exec('SELECT * FROM push_preferences WHERE device_id = ? AND pc_id = ?', deviceId, pcId)
          .toArray()[0];
        return jsonResponse({ ok: true, preferences: normalizePrefsRow(updatedRow, deviceId, pcId) });
      }

      if (url.pathname === '/api/push/test' && request.method === 'POST') {
        if (!this._checkRateLimit(`testpush:${deviceId}`, 12, 300_000)) {
          return jsonResponse({ ok: false, error: 'rate_limited' }, 429);
        }
        if (!this.env.VAPID_PUBLIC_KEY || !this.env.VAPID_PRIVATE_KEY) {
          return jsonResponse({ ok: false, error: 'vapid_not_configured' }, 503);
        }
        const subs = this.sql
          .exec('SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE pc_id = ? AND device_id = ?', pcId, deviceId)
          .toArray()[0]?.cnt || 0;
        if (Number(subs) === 0) {
          return jsonResponse({ ok: false, error: 'no_push_subscription' }, 400);
        }
        const result = await this._dispatchNotification({
          pcId,
          eventId: `test:${deviceId}:${Date.now()}`,
          type: 'pc_alert',
          title: 'ARIAL Test Notification',
          body: 'Closed-app push notifications are active on this device.',
          tag: 'arial-test',
          route: '/?page=notifications',
          urgent: false,
          targetDeviceId: deviceId,
          bypassPreferences: true,
        });
        return jsonResponse(result, result.deliveredCount > 0 ? 200 : 502);
      }

      if (url.pathname === '/api/notifications' && request.method === 'GET') {
        const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 50)));
        const rows = this.sql
          .exec('SELECT * FROM notifications WHERE pc_id = ? ORDER BY created_at DESC LIMIT ?', pcId, limit)
          .toArray();
        const unread = this.sql
          .exec('SELECT COUNT(*) AS cnt FROM notifications WHERE pc_id = ? AND read_at IS NULL', pcId)
          .toArray()[0]?.cnt || 0;
        return jsonResponse({
          ok: true,
          unreadCount: Number(unread),
          items: rows.map((r) => ({
            eventId: r.event_id,
            type: r.type,
            title: r.title,
            body: r.body,
            tag: r.tag || r.event_id,
            route: r.route,
            urgent: Boolean(r.urgent),
            metadata: (() => { try { return JSON.parse(r.metadata_json || '{}'); } catch { return {}; } })(),
            createdAt: Number(r.created_at),
            deliveredCount: Number(r.delivered_count || 0),
            readAt: r.read_at ? Number(r.read_at) : null,
          })),
        });
      }

      if (url.pathname === '/api/notifications/read' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const now = Date.now();
        if (Array.isArray(body.eventIds) && body.eventIds.length > 0) {
          for (const eid of body.eventIds.slice(0, 100)) {
            this.sql.exec('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE pc_id = ? AND event_id = ?', now, pcId, String(eid));
          }
        } else {
          this.sql.exec('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE pc_id = ?', now, pcId);
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/api/reminders' && request.method === 'GET') {
        const rows = this.sql
          .exec("SELECT * FROM reminders WHERE pc_id = ? AND status != 'deleted' ORDER BY due_at ASC", pcId)
          .toArray();
        return jsonResponse({
          ok: true,
          items: rows.map((r) => ({
            id: r.id,
            title: r.title,
            body: r.body || '',
            dueAt: Number(r.due_at),
            schedule: r.schedule,
            runTime: r.run_time || '',
            weekday: Number.isInteger(r.weekday) ? r.weekday : Number(r.weekday || 0),
            tzOffsetMin: Number(r.tz_offset_min || 0),
            status: r.status,
            lastFiredAt: r.last_fired_at ? Number(r.last_fired_at) : null,
          })),
        });
      }

      if (url.pathname === '/api/reminders' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const id = String(body.id || crypto.randomUUID()).slice(0, 64);
        const title = String(body.title || '').trim().slice(0, 120);
        const dueAt = Number(body.dueAt);
        if (!title || !Number.isFinite(dueAt) || dueAt <= 0) {
          return jsonResponse({ ok: false, error: 'invalid_reminder' }, 400);
        }
        const schedule = ['once', 'daily', 'weekly'].includes(body.schedule) ? body.schedule : 'once';
        const status = body.status === 'paused' ? 'paused' : 'active';
        const now = Date.now();
        this.sql.exec(
          `INSERT INTO reminders (id, pc_id, device_id, title, body, due_at, schedule, run_time, weekday, tz_offset_min, status, last_fired_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             body = excluded.body,
             due_at = excluded.due_at,
             schedule = excluded.schedule,
             run_time = excluded.run_time,
             weekday = excluded.weekday,
             tz_offset_min = excluded.tz_offset_min,
             status = excluded.status,
             updated_at = excluded.updated_at`,
          id,
          pcId,
          deviceId,
          title,
          String(body.body || '').slice(0, 400),
          dueAt,
          schedule,
          String(body.runTime || '').slice(0, 10),
          Number.isFinite(Number(body.weekday)) ? Number(body.weekday) : 0,
          Number.isFinite(Number(body.tzOffsetMin)) ? Number(body.tzOffsetMin) : 0,
          status,
          now,
          now
        );
        await this._armNextReminderAlarm();
        return jsonResponse({ ok: true, id, dueAt, schedule, status });
      }

      const remDelMatch = url.pathname.match(/^\/api\/reminders\/([^/]+)$/);
      if (remDelMatch && request.method === 'DELETE') {
        const remId = decodeURIComponent(remDelMatch[1]);
        this.sql.exec('DELETE FROM reminders WHERE id = ? AND pc_id = ?', remId, pcId);
        await this._armNextReminderAlarm();
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ ok: false, error: 'not_found' }, 404);
    }

    // -------------------------------------------------------------------------
    // Existing Pairing & WebSocket Relay Routes
    // -------------------------------------------------------------------------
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
        this.sql.exec('DELETE FROM push_subscriptions WHERE device_id = ? AND pc_id = ?', msg.deviceId, meta.pcId);
        this.sql.exec('DELETE FROM push_preferences WHERE device_id = ? AND pc_id = ?', msg.deviceId, meta.pcId);
        for (const other of this.ctx.getWebSockets()) {
          const om = other.deserializeAttachment();
          if (om && om.pcId === meta.pcId && om.deviceId === msg.deviceId) {
            this._send(other, { type: 'device.revoked', deviceId: msg.deviceId });
            try { other.close(4003, 'device_revoked'); } catch {}
          }
        }
        return;
      }
      if (msg.type === 'notify.emit') {
        const res = await this._dispatchNotification({
          pcId: meta.pcId,
          eventId: msg.eventId,
          type: msg.eventType,
          title: msg.title,
          body: msg.body,
          tag: msg.tag,
          route: msg.route,
          urgent: Boolean(msg.urgent),
          metadata: msg.metadata || {},
          targetDeviceId: msg.targetDeviceId || null,
        });
        this._send(ws, { type: 'notify.ack', eventId: msg.eventId, ...res });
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
      return jsonResponse({
        ok: true,
        mode: 'free-fixed-worker',
        stun: FREE_STUN_SERVERS,
        pushReady: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
      });
    }
    if (request.method === 'POST' && url.pathname === '/v1/turn') {
      return jsonResponse({ ok: true, iceServers: FREE_STUN_SERVERS, ttl: 3600, freeMode: true });
    }

    if (url.pathname.startsWith('/api/')) {
      const pcId = String(request.headers.get('X-ARIAL-PC-ID') || '').trim();
      if (!pcId) return jsonResponse({ ok: false, error: 'missing_pc_id' }, 401);
      const id = env.PC_RELAY.idFromName(pcId);
      return env.PC_RELAY.get(id).fetch(request);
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
