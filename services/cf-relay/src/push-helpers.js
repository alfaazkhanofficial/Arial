export const DEFAULT_EVENT_TYPES = {
  task_finished: true,
  task_failed: true,
  approval_needed: true,
  reminder: true,
  pc_alert: true,
};

export function toBase64Url(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str) {
  const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256Base64Url(input) {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toBase64Url(digest);
}

export async function verifyEcdsa(spkiB64Url, payloadStr, sigB64Url) {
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

export function normalizePrefsRow(row, deviceId, pcId) {
  const types = { ...DEFAULT_EVENT_TYPES };
  if (row?.types_json) {
    try {
      const parsed = JSON.parse(row.types_json);
      for (const k of Object.keys(DEFAULT_EVENT_TYPES)) {
        if (typeof parsed[k] === 'boolean') types[k] = parsed[k];
      }
    } catch {}
  }
  return {
    deviceId,
    pcId,
    enabled: row ? Boolean(row.enabled) : true,
    previews: row ? Boolean(row.previews) : false,
    types,
    quietHours: {
      enabled: row ? Boolean(row.quiet_enabled) : false,
      start: row?.quiet_start || '22:00',
      end: row?.quiet_end || '07:00',
      tzOffsetMin: Number.isFinite(Number(row?.tz_offset_min)) ? Number(row.tz_offset_min) : 0,
      urgentOverride: row ? Boolean(row.urgent_override) : true,
    },
    updatedAt: Number(row?.updated_at || 0),
  };
}

export function parseHhMmToMinutes(str, fallbackMin) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || '').trim());
  if (!m) return fallbackMin;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallbackMin;
  return h * 60 + min;
}

export function isInQuietHours(nowMs, quietHours) {
  if (!quietHours?.enabled) return false;
  // tzOffsetMin uses east-positive minutes (e.g. +330 for UTC+05:30 = -getTimezoneOffset())
  const offsetMs = (Number(quietHours.tzOffsetMin) || 0) * 60_000;
  const localDate = new Date(nowMs + offsetMs);
  const curMin = localDate.getUTCHours() * 60 + localDate.getUTCMinutes();
  const startMin = parseHhMmToMinutes(quietHours.start, 22 * 60);
  const endMin = parseHhMmToMinutes(quietHours.end, 7 * 60);
  if (startMin === endMin) return true;
  if (startMin < endMin) return curMin >= startMin && curMin < endMin;
  return curMin >= startMin || curMin < endMin;
}

export function hiddenPreviewText(eventType) {
  switch (eventType) {
    case 'task_finished':
      return 'Task finished — Open ARIAL to view result';
    case 'task_failed':
      return 'Task needs attention — Open ARIAL to inspect';
    case 'approval_needed':
      return 'Approval needed on your PC — Tap to review';
    case 'reminder':
      return 'Scheduled reminder — Open ARIAL';
    case 'pc_alert':
    default:
      return 'New PC alert — Open ARIAL';
  }
}

export function computeNextReminderDue(reminder, nowMs) {
  const baseDue = Number(reminder.due_at || nowMs);
  if (reminder.schedule === 'daily') {
    let next = baseDue + 24 * 60 * 60 * 1000;
    while (next <= nowMs) next += 24 * 60 * 60 * 1000;
    return next;
  }
  if (reminder.schedule === 'weekly') {
    let next = baseDue + 7 * 24 * 60 * 60 * 1000;
    while (next <= nowMs) next += 7 * 24 * 60 * 60 * 1000;
    return next;
  }
  return null;
}
