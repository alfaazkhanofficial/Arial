import React, { useCallback, useEffect, useState } from 'react';
import { BellIcon, BellOffIcon } from './NotificationIcons';
import {
  BrowserPermissionState,
  DEFAULT_PUSH_PREFERENCES,
  disablePushNotifications,
  enablePushNotifications,
  fetchPushPreferences,
  getBrowserPushEndpoint,
  getNotificationSupportState,
  NotificationSupportState,
  sendTestPush,
  updatePushPreferences,
} from '../lib/push';
import type { PairedPcRecord } from '../lib/crypto';
import type { NotificationEventType, PushPreferences, PushPreferencesPatch } from '../types';

export interface PushSettingsSectionProps {
  pairedPc: PairedPcRecord | null;
  open: boolean;
  onSubscriptionChanged?: () => void;
}

const EVENT_TYPE_LABELS: Array<{ key: NotificationEventType; label: string; hint: string }> = [
  { key: 'task_finished', label: 'Task finished', hint: 'When a desktop task completes' },
  { key: 'task_failed', label: 'Task failed', hint: 'When a task or routine errors' },
  { key: 'approval_needed', label: 'Approvals needed', hint: 'Sensitive actions requiring confirmation' },
  { key: 'reminder', label: 'Reminders & routines', hint: 'Phone reminders and scheduled routines' },
  { key: 'pc_alert', label: 'PC alerts', hint: 'Hardware, battery, and test notifications' },
];

function formatTzOffset(offsetMin: number): string {
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

export const PushSettingsSection: React.FC<PushSettingsSectionProps> = ({
  pairedPc,
  open,
  onSubscriptionChanged,
}) => {
  const [support, setSupport] = useState<NotificationSupportState>(() => getNotificationSupportState());
  const [prefs, setPrefs] = useState<PushPreferences>(DEFAULT_PUSH_PREFERENCES);
  const [subscribed, setSubscribed] = useState(false);
  const [vapidConfigured, setVapidConfigured] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadState = useCallback(async () => {
    const nextSupport = getNotificationSupportState();
    setSupport(nextSupport);
    if (!pairedPc) return;
    setLoading(true);
    try {
      const [res, localEndpoint] = await Promise.all([
        fetchPushPreferences(pairedPc),
        getBrowserPushEndpoint(),
      ]);
      setPrefs(res.preferences || DEFAULT_PUSH_PREFERENCES);
      setVapidConfigured(Boolean(res.vapidConfigured));
      setSubscribed(Boolean(res.subscribed && localEndpoint));
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to load notification preferences.',
      });
    } finally {
      setLoading(false);
    }
  }, [pairedPc]);

  useEffect(() => {
    if (open) {
      setFeedback(null);
      loadState();
    }
  }, [open, loadState]);

  async function handleEnableTap() {
    if (!pairedPc || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await enablePushNotifications(pairedPc);
      setSupport(getNotificationSupportState());
      if (res.ok) {
        if (res.preferences) setPrefs(res.preferences);
        setSubscribed(true);
        setFeedback({ kind: 'ok', text: 'Push notifications enabled on this device.' });
        onSubscriptionChanged?.();
      } else {
        setFeedback({ kind: 'err', text: res.error || 'Could not enable push notifications.' });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to register push subscription.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableTap() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await disablePushNotifications(pairedPc);
      setSubscribed(false);
      setFeedback({ kind: 'ok', text: 'Push subscription removed from this device.' });
      onSubscriptionChanged?.();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to disable push notifications.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function patchPrefs(patch: PushPreferencesPatch) {
    if (!pairedPc || busy) return;
    const prev = prefs;
    const optimistic: PushPreferences = {
      ...prefs,
      ...patch,
      types: patch.types ? { ...prefs.types, ...patch.types } : prefs.types,
      quietHours: patch.quietHours ? { ...prefs.quietHours, ...patch.quietHours } : prefs.quietHours,
    };
    setPrefs(optimistic);
    setBusy(true);
    setFeedback(null);
    try {
      const res = await updatePushPreferences(pairedPc, patch);
      if (res.preferences) setPrefs(res.preferences);
    } catch (err) {
      setPrefs(prev);
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not update setting.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTestPush() {
    if (!pairedPc || testing) return;
    setTesting(true);
    setFeedback(null);
    try {
      const res = await sendTestPush(pairedPc);
      if (res.ok && Number(res.deliveredCount || 0) > 0) {
        setFeedback({
          kind: 'ok',
          text: `Test push sent (${res.deliveredCount} subscription${res.deliveredCount === 1 ? '' : 's'}).`,
        });
      } else {
        setFeedback({
          kind: 'err',
          text: res.error || 'Push service accepted request with 0 active deliveries.',
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Test push failed.',
      });
    } finally {
      setTesting(false);
    }
  }

  const perm: BrowserPermissionState = support.permission;
  const pillClass =
    perm === 'granted' && subscribed
      ? 'np-pill np-pill-ok'
      : perm === 'denied' || (!support.supported && !support.needsHomeScreenInstall)
      ? 'np-pill np-pill-err'
      : 'np-pill np-pill-warn';

  const statusLabel = support.needsHomeScreenInstall
    ? 'Add to Home Screen'
    : !support.supported
    ? 'Unsupported'
    : perm === 'denied'
    ? 'Blocked'
    : perm === 'granted' && subscribed
    ? 'Active'
    : perm === 'granted'
    ? 'Not Registered'
    : 'Off';

  return (
    <div className="glass-panel p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {perm === 'denied' ? (
              <BellOffIcon className="w-4 h-4 text-red-300 shrink-0" />
            ) : (
              <BellIcon className="w-4 h-4 text-cyan-300 shrink-0" />
            )}
            <h3 className="text-sm font-medium text-white/95">Closed-App Notifications</h3>
          </div>
          <p className="text-xs text-white/55 mt-1">
            Receive real alerts on this phone when ARIAL finishes work, needs approval, or fires a reminder.
          </p>
        </div>
        <span className={pillClass}>{statusLabel}</span>
      </div>

      {!pairedPc ? (
        <p className="text-xs text-white/55">Pair this phone with your PC first to configure push alerts.</p>
      ) : support.needsHomeScreenInstall ? (
        <div className="rounded-xl border border-amber-300/25 bg-black/30 p-3 space-y-1.5 text-xs text-white/80">
          <p className="font-medium text-amber-200">iPhone / iPad setup required</p>
          <p>1. Open this site in Safari and tap the Share icon.</p>
          <p>2. Choose Add to Home Screen, then launch ARIAL Remote from that Home Screen icon.</p>
          <p>3. Come back here and tap Enable Notifications.</p>
        </div>
      ) : !support.supported ? (
        <p className="text-xs text-red-300">
          This browser does not expose PushManager / Notification APIs in this context.
        </p>
      ) : (
        <>
          {!vapidConfigured && (
            <p className="text-xs text-amber-200">
              Server VAPID keys are not configured on the Cloudflare Worker yet.
            </p>
          )}

          {perm === 'denied' && (
            <p className="text-xs text-red-300">
              Browser notification permission is denied. Enable Notifications for this site in browser settings, then reload.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {perm !== 'granted' || !subscribed ? (
              <button
                type="button"
                disabled={busy || loading || perm === 'denied' || !vapidConfigured}
                onClick={handleEnableTap}
                className="btn-ice px-4 py-2 text-xs font-semibold disabled:opacity-40"
              >
                {busy
                  ? 'Enabling…'
                  : perm === 'granted'
                  ? 'Register This Phone'
                  : 'Enable Notifications'}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleDisableTap}
                className="px-3.5 py-2 rounded-full text-xs border border-white/15 bg-white/5 text-white/80 hover:bg-white/10 disabled:opacity-40"
              >
                {busy ? 'Updating…' : 'Turn Off on Phone'}
              </button>
            )}

            <button
              type="button"
              disabled={testing || busy || perm !== 'granted' || !subscribed || !vapidConfigured}
              onClick={handleTestPush}
              className="px-3.5 py-2 rounded-full text-xs border border-white/15 bg-white/5 text-white/90 hover:bg-white/10 disabled:opacity-40"
            >
              {testing ? 'Sending test…' : 'Send Test Notification'}
            </button>
          </div>

          {loading ? (
            <p className="text-xs text-white/50">Syncing preferences from relay…</p>
          ) : (
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white/90">Deliver Pushes to This Phone</div>
                  <div className="text-[11px] text-white/50">Master switch for this paired device</div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => patchPrefs({ enabled: !prefs.enabled })}
                  className={prefs.enabled ? 'np-switch np-switch-on' : 'np-switch'}
                >
                  {prefs.enabled ? 'On' : 'Paused'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white/90">Lock-Screen Preview Details</div>
                  <div className="text-[11px] text-white/50">
                    {prefs.previews
                      ? 'Shows task title & message snippet'
                      : 'Hidden by default for lock-screen privacy'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => patchPrefs({ previews: !prefs.previews })}
                  className={prefs.previews ? 'np-switch np-switch-on' : 'np-switch'}
                >
                  {prefs.previews ? 'Shown' : 'Hidden'}
                </button>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="micro-label">Alert Types</div>
                {EVENT_TYPE_LABELS.map((item) => {
                  const active = Boolean(prefs.types?.[item.key]);
                  return (
                    <div key={item.key} className="flex items-center justify-between gap-3 py-1">
                      <div className="min-w-0">
                        <div className="text-xs text-white/90">{item.label}</div>
                        <div className="text-[11px] text-white/45 truncate">{item.hint}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy || !prefs.enabled}
                        onClick={() => patchPrefs({ types: { [item.key]: !active } })}
                        className={active ? 'np-switch np-switch-on' : 'np-switch'}
                      >
                        {active ? 'On' : 'Off'}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white/90">Quiet Hours</div>
                    <div className="text-[11px] text-white/50">
                      Local schedule ({formatTzOffset(prefs.quietHours.tzOffsetMin)})
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      patchPrefs({
                        quietHours: {
                          enabled: !prefs.quietHours.enabled,
                          tzOffsetMin: -new Date().getTimezoneOffset(),
                        },
                      })
                    }
                    className={prefs.quietHours.enabled ? 'np-switch np-switch-on' : 'np-switch'}
                  >
                    {prefs.quietHours.enabled ? 'On' : 'Off'}
                  </button>
                </div>

                {prefs.quietHours.enabled && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-[11px] text-white/60 space-y-1">
                        <span>Start</span>
                        <input
                          type="time"
                          className="np-field"
                          value={prefs.quietHours.start}
                          onChange={(e) =>
                            patchPrefs({
                              quietHours: {
                                start: e.target.value,
                                tzOffsetMin: -new Date().getTimezoneOffset(),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="block text-[11px] text-white/60 space-y-1">
                        <span>End</span>
                        <input
                          type="time"
                          className="np-field"
                          value={prefs.quietHours.end}
                          onChange={(e) =>
                            patchPrefs({
                              quietHours: {
                                end: e.target.value,
                                tzOffsetMin: -new Date().getTimezoneOffset(),
                              },
                            })
                          }
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-white/75">Allow urgent alerts (approvals & failures)</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          patchPrefs({
                            quietHours: { urgentOverride: !prefs.quietHours.urgentOverride },
                          })
                        }
                        className={prefs.quietHours.urgentOverride ? 'np-switch np-switch-on' : 'np-switch'}
                      >
                        {prefs.quietHours.urgentOverride ? 'Allowed' : 'Silenced'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {feedback && (
        <p className={feedback.kind === 'ok' ? 'text-xs text-emerald-300' : 'text-xs text-amber-200'}>
          {feedback.text}
        </p>
      )}
    </div>
  );
};
