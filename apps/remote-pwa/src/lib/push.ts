import { getOrCreateDeviceIdentity, PairedPcRecord, signWithDeviceKey } from './crypto';
import type { Page, PushNotificationItem, PushPreferences, PushPreferencesPatch, ScheduledReminderItem } from '../types';

export type BrowserPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotificationSupportState {
  supported: boolean;
  permission: BrowserPermissionState;
  isIOS: boolean;
  isStandalone: boolean;
  needsHomeScreenInstall: boolean;
}

export interface PushPreferencesResponse {
  ok: boolean;
  publicKey: string;
  vapidConfigured: boolean;
  subscribed: boolean;
  subscriptionCount: number;
  preferences: PushPreferences;
}

export const DEFAULT_PUSH_PREFERENCES: PushPreferences = {
  enabled: true,
  previews: false,
  types: {
    task_finished: true,
    task_failed: true,
    approval_needed: true,
    reminder: true,
    pc_alert: true,
  },
  quietHours: {
    enabled: false,
    start: '22:00',
    end: '07:00',
    tzOffsetMin: typeof Intl !== 'undefined' ? -new Date().getTimezoneOffset() : 0,
    urgentOverride: true,
  },
};

export function getNotificationSupportState(): NotificationSupportState {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      permission: 'unsupported',
      isIOS: false,
      isStandalone: false,
      needsHomeScreenInstall: false,
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  const needsHomeScreenInstall = isIOS && !isStandalone;

  const hasApis =
    typeof Notification !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  if (!hasApis) {
    return {
      supported: false,
      permission: 'unsupported',
      isIOS,
      isStandalone,
      needsHomeScreenInstall,
    };
  }

  const permission = (Notification.permission || 'default') as BrowserPermissionState;
  return {
    supported: true,
    permission,
    isIOS,
    isStandalone,
    needsHomeScreenInstall,
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

function getRelayBase(pairing: PairedPcRecord): string {
  const raw = pairing.relayUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return raw
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/$/, '');
}

async function signedRelayFetch<T = Record<string, unknown>>(
  pairing: PairedPcRecord,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  if (!pairing?.pcId) {
    throw new Error('Pair with your PC first.');
  }
  const base = getRelayBase(pairing);
  const url = new URL(path, base);
  const method = String(init.method || 'GET').toUpperCase();
  const ts = String(Date.now());
  const identity = await getOrCreateDeviceIdentity();
  const canonical = `${method}:${url.pathname}:${pairing.pcId}:${identity.deviceId}:${ts}`;
  const sig = await signWithDeviceKey(identity.keyPair.privateKey, canonical);

  const headers = new Headers(init.headers || {});
  headers.set('X-ARIAL-PC-ID', pairing.pcId);
  headers.set('X-ARIAL-Device-ID', identity.deviceId);
  headers.set('X-ARIAL-Timestamp', ts);
  headers.set('X-ARIAL-Signature', sig);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url.toString(), { ...init, method, headers });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function getBrowserPushEndpoint(): Promise<string | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint || null;
  } catch {
    return null;
  }
}

export async function fetchPushPreferences(pairing: PairedPcRecord): Promise<PushPreferencesResponse> {
  return signedRelayFetch<PushPreferencesResponse>(pairing, '/api/push/preferences', { method: 'GET' });
}

export async function updatePushPreferences(
  pairing: PairedPcRecord,
  patch: PushPreferencesPatch
): Promise<PushPreferencesResponse> {
  return signedRelayFetch<PushPreferencesResponse>(pairing, '/api/push/preferences', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function enablePushNotifications(pairing: PairedPcRecord): Promise<{
  ok: boolean;
  permission: BrowserPermissionState;
  preferences?: PushPreferences;
  error?: string;
}> {
  const support = getNotificationSupportState();
  if (support.needsHomeScreenInstall) {
    return {
      ok: false,
      permission: 'unsupported',
      error: 'Add ARIAL Remote to your iPhone/iPad Home Screen first, then open it from the icon.',
    };
  }
  if (!support.supported) {
    return {
      ok: false,
      permission: 'unsupported',
      error: 'Push notifications are not supported by this browser.',
    };
  }

  const perm = (await Notification.requestPermission()) as BrowserPermissionState;
  if (perm !== 'granted') {
    return {
      ok: false,
      permission: perm,
      error:
        perm === 'denied'
          ? 'Notification permission is blocked in browser/site settings.'
          : 'Notification permission was dismissed.',
    };
  }

  const prefState = await fetchPushPreferences(pairing);
  if (!prefState.vapidConfigured || !prefState.publicKey) {
    return {
      ok: false,
      permission: perm,
      error: 'Worker VAPID push keys are not configured yet.',
    };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const appServerKey = urlBase64ToUint8Array(prefState.publicKey);

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey,
    });
  }

  const subJson = sub.toJSON();
  if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
    throw new Error('Browser did not return valid Web Push subscription keys.');
  }

  await signedRelayFetch(pairing, '/api/push/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      endpoint: subJson.endpoint,
      keys: {
        p256dh: subJson.keys.p256dh,
        auth: subJson.keys.auth,
      },
    }),
  });

  const updated = await updatePushPreferences(pairing, {
    enabled: true,
    quietHours: {
      tzOffsetMin: -new Date().getTimezoneOffset(),
    },
  });

  return {
    ok: true,
    permission: perm,
    preferences: updated.preferences,
  };
}

export async function disablePushNotifications(pairing: PairedPcRecord | null): Promise<void> {
  let endpoint = '';
  try {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        endpoint = sub.endpoint || '';
        await sub.unsubscribe().catch(() => false);
      }
    }
  } catch {}

  if (pairing?.pcId) {
    await signedRelayFetch(pairing, '/api/push/subscriptions', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }).catch(() => undefined);
  }
}

export async function sendTestPush(pairing: PairedPcRecord): Promise<{
  ok: boolean;
  deliveredCount?: number;
  skippedQuietHours?: number;
  error?: string;
}> {
  return signedRelayFetch(pairing, '/api/push/test', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function fetchNotifications(
  pairing: PairedPcRecord,
  limit = 60
): Promise<{ ok: boolean; unreadCount: number; items: PushNotificationItem[] }> {
  return signedRelayFetch(pairing, `/api/notifications?limit=${limit}`, { method: 'GET' });
}

export async function markNotificationsRead(pairing: PairedPcRecord, eventIds?: string[]): Promise<void> {
  await signedRelayFetch(pairing, '/api/notifications/read', {
    method: 'POST',
    body: JSON.stringify(eventIds && eventIds.length > 0 ? { eventIds } : {}),
  });
}

export async function fetchReminders(
  pairing: PairedPcRecord
): Promise<{ ok: boolean; items: ScheduledReminderItem[] }> {
  return signedRelayFetch(pairing, '/api/reminders', { method: 'GET' });
}

export async function saveReminder(
  pairing: PairedPcRecord,
  reminder: {
    id?: string;
    title: string;
    body?: string;
    dueAt: number;
    schedule: 'once' | 'daily' | 'weekly';
    runTime?: string;
    weekday?: number;
    tzOffsetMin?: number;
    status?: 'active' | 'paused';
  }
): Promise<{ ok: boolean; id: string; dueAt: number; schedule: string; status: string }> {
  return signedRelayFetch(pairing, '/api/reminders', {
    method: 'POST',
    body: JSON.stringify({
      ...reminder,
      tzOffsetMin: reminder.tzOffsetMin ?? -new Date().getTimezoneOffset(),
    }),
  });
}

export async function deleteReminder(pairing: PairedPcRecord, id: string): Promise<void> {
  await signedRelayFetch(pairing, `/api/reminders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

const VALID_PAGES = new Set<Page>(['home', 'chat', 'tasks', 'notes', 'note-editor', 'routines', 'notifications']);

export function parseNotificationRoute(
  rawRoute: string | undefined | null,
  fallbackPage: Page = 'notifications'
): { page: Page; approvalId: string | null } {
  try {
    const url = new URL(rawRoute || '/', typeof window !== 'undefined' ? window.location.origin : 'https://arial.local');
    const pageParam = url.searchParams.get('page') as Page | null;
    const approvalId = url.searchParams.get('approval');
    if (pageParam && VALID_PAGES.has(pageParam)) {
      return { page: pageParam, approvalId };
    }
    return { page: fallbackPage, approvalId };
  } catch {
    return { page: fallbackPage, approvalId: null };
  }
}
