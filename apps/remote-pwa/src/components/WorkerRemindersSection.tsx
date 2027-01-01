import React, { useCallback, useEffect, useState } from 'react';
import { AlarmClockIcon } from './NotificationIcons';
import { Trash2Icon } from './Icons';
import { deleteReminder, fetchReminders, saveReminder } from '../lib/push';
import type { PairedPcRecord } from '../lib/crypto';
import type { ScheduledReminderItem } from '../types';

export interface WorkerRemindersSectionProps {
  pairedPc: PairedPcRecord | null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function defaultLocalDatetime(): string {
  const d = new Date(Date.now() + 15 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function computeRecurringDueAt(schedule: 'daily' | 'weekly', runTime: string, weekday: number): number {
  const [hhStr, mmStr] = (runTime || '09:00').split(':');
  const hh = Number(hhStr) || 0;
  const mm = Number(mmStr) || 0;
  const now = new Date();
  const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
  if (schedule === 'daily') {
    if (candidate.getTime() <= Date.now()) candidate.setDate(candidate.getDate() + 1);
    return candidate.getTime();
  }
  const dayDiff = (weekday - candidate.getDay() + 7) % 7;
  candidate.setDate(candidate.getDate() + dayDiff);
  if (candidate.getTime() <= Date.now()) candidate.setDate(candidate.getDate() + 7);
  return candidate.getTime();
}

export const WorkerRemindersSection: React.FC<WorkerRemindersSectionProps> = ({ pairedPc }) => {
  const [items, setItems] = useState<ScheduledReminderItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [schedule, setSchedule] = useState<'once' | 'daily' | 'weekly'>('once');
  const [dateTimeLocal, setDateTimeLocal] = useState(defaultLocalDatetime);
  const [runTime, setRunTime] = useState('09:00');
  const [weekday, setWeekday] = useState<number>(() => new Date().getDay());

  const load = useCallback(async () => {
    if (!pairedPc) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchReminders(pairedPc);
      setItems(Array.isArray(res.items) ? res.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reminders.');
    } finally {
      setLoading(false);
    }
  }, [pairedPc]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!pairedPc || saving) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a reminder title.');
      return;
    }

    let dueAt = 0;
    if (schedule === 'once') {
      dueAt = new Date(dateTimeLocal).getTime();
      if (!Number.isFinite(dueAt) || dueAt <= Date.now()) {
        setError('Pick a future date and time.');
        return;
      }
    } else {
      dueAt = computeRecurringDueAt(schedule, runTime, weekday);
    }

    setSaving(true);
    setError(null);
    try {
      await saveReminder(pairedPc, {
        title: cleanTitle,
        body: body.trim(),
        dueAt,
        schedule,
        runTime: schedule === 'once' ? '' : runTime,
        weekday,
      });
      setTitle('');
      setBody('');
      setDateTimeLocal(defaultLocalDatetime());
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save reminder.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!pairedPc) return;
    const prev = items;
    setItems((cur) => cur.filter((x) => x.id !== id));
    try {
      await deleteReminder(pairedPc, id);
    } catch (err) {
      setItems(prev);
      setError(err instanceof Error ? err.message : 'Failed to delete reminder.');
    }
  }

  return (
    <section className="glass-panel p-4 space-y-3 mt-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <AlarmClockIcon className="w-4 h-4 text-cyan-300" />
            <h3 className="text-sm font-medium text-white/95">Phone Reminders (PC-Off Alarms)</h3>
          </div>
          <p className="text-xs text-white/55 mt-1">
            Scheduled on Cloudflare Durable Object Alarms — pushes to your phone even when your PC is off.
          </p>
        </div>
        <span className="np-pill np-pill-cyan">Always On</span>
      </div>

      {!pairedPc ? (
        <p className="text-xs text-white/55">Pair with your PC first to schedule phone reminders.</p>
      ) : (
        <>
          <form onSubmit={handleCreate} className="space-y-2.5 pt-1">
            <input
              type="text"
              placeholder="Reminder title (e.g. Check build status)"
              className="np-field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
            />
            <input
              type="text"
              placeholder="Optional note"
              className="np-field"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={300}
            />

            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] text-white/60 space-y-1">
                <span>Repeat</span>
                <select
                  className="np-field"
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value as 'once' | 'daily' | 'weekly')}
                >
                  <option value="once">One time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>

              {schedule === 'once' ? (
                <label className="block text-[11px] text-white/60 space-y-1">
                  <span>When</span>
                  <input
                    type="datetime-local"
                    className="np-field"
                    value={dateTimeLocal}
                    onChange={(e) => setDateTimeLocal(e.target.value)}
                  />
                </label>
              ) : (
                <label className="block text-[11px] text-white/60 space-y-1">
                  <span>Time</span>
                  <input
                    type="time"
                    className="np-field"
                    value={runTime}
                    onChange={(e) => setRunTime(e.target.value)}
                  />
                </label>
              )}
            </div>

            {schedule === 'weekly' && (
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day, idx) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setWeekday(idx)}
                    className={weekday === idx ? 'np-switch np-switch-on' : 'np-switch'}
                  >
                    {day}
                  </button>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="btn-ice w-full py-2 text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Scheduling…' : 'Schedule Reminder'}
            </button>
          </form>

          {error && <p className="text-xs text-amber-200">{error}</p>}

          <div className="space-y-2 pt-2 border-t border-white/10">
            {loading && items.length === 0 ? (
              <p className="text-xs text-white/50">Loading scheduled reminders…</p>
            ) : items.length === 0 ? (
              <p className="text-xs text-white/50">No Worker-scheduled reminders yet.</p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white/95 truncate">{item.title}</div>
                    {item.body && <div className="text-[11px] text-white/60 truncate">{item.body}</div>}
                    <div className="text-[11px] font-mono text-white/45 mt-0.5">
                      {item.status === 'fired' ? 'Fired' : new Date(item.dueAt).toLocaleString()} • {item.schedule}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label="Delete reminder"
                    className="p-1.5 rounded-lg text-white/50 hover:text-red-300 hover:bg-white/5 shrink-0"
                  >
                    <Trash2Icon className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </section>
  );
};
