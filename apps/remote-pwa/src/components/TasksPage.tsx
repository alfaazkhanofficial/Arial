import React, { useMemo, useState } from 'react';
import * as chrono from 'chrono-node';
import { NoteItem } from '../types';
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronLeftIcon,
  ClockIcon,
  ListTodoIcon,
  RepeatIcon,
  StarIcon,
  Trash2Icon,
  XIcon,
} from './Icons';

interface TasksPageProps {
  todos: NoteItem[];
  deviceId: string;
  onBack: () => void;
  onSaveTodo: (item: NoteItem) => void;
  onToggleTodo: (item: NoteItem) => void;
  onDeleteTodo: (item: NoteItem) => void;
}

const QUICK_HOURS = [
  { label: '9 AM', h: 9 },
  { label: '1 PM', h: 13 },
  { label: '6 PM', h: 18 },
  { label: '9 PM', h: 21 },
];

const RECURRENCES = [
  { rule: null as string | null, label: 'No repeat' },
  { rule: 'daily', label: 'Daily' },
  { rule: 'weekdays', label: 'Weekdays' },
  { rule: 'every:1w', label: 'Weekly' },
  { rule: 'every:1m', label: 'Monthly' },
];

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function sameDay(ts: number | null | undefined, dayStart: number) {
  if (!ts) return false;
  return startOfDay(new Date(ts)) === dayStart;
}

function formatDueBadge(ts: number | null) {
  if (!ts) return '';
  const d = new Date(ts);
  const todayStart = startOfDay(new Date());
  const diffDays = Math.round((startOfDay(d) - todayStart) / 86400000);
  const dayStr =
    diffDays === 0
      ? 'Today'
      : diffDays === 1
        ? 'Tomorrow'
        : diffDays === -1
          ? 'Yesterday'
          : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const hrs = d.getHours();
  const mins = d.getMinutes();
  if (hrs === 0 && mins === 0) return dayStr;
  const ap = hrs >= 12 ? 'PM' : 'AM';
  const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
  const t = mins === 0 ? `${h12} ${ap}` : `${h12}:${String(mins).padStart(2, '0')} ${ap}`;
  return `${dayStr} · ${t}`;
}

function formatRecurrenceLabel(rule?: string | null) {
  if (!rule) return '';
  if (rule === 'daily') return 'Every day';
  if (rule === 'weekdays') return 'Weekdays';
  if (rule === 'every:1w') return 'Weekly';
  if (rule === 'every:1m') return 'Monthly';
  return 'Repeats';
}

function getGreeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export const TasksPage: React.FC<TasksPageProps> = ({ todos, deviceId, onBack, onSaveTodo, onToggleTodo, onDeleteTodo }) => {
  const [view, setView] = useState<'all' | 'today' | 'done'>('today');
  const [draft, setDraft] = useState('');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [pickedDate, setPickedDate] = useState<Date | null>(null);
  const [pickedHour, setPickedHour] = useState<number | null>(null);
  const [pickedRecurrence, setPickedRecurrence] = useState<string | null>(null);
  const [detailTodo, setDetailTodo] = useState<NoteItem | null>(null);

  const todayStart = startOfDay(new Date());
  const parsed = useMemo(() => {
    const raw = draft.trim();
    if (!raw) return [];
    const normalized = raw
      .replace(/\baaj\b/gi, 'today')
      .replace(/\bkal\b/gi, 'tomorrow')
      .replace(/\bparso\b/gi, 'in 2 days')
      .replace(/\bsubah\b/gi, '9am')
      .replace(/\bdopahar\b/gi, '1pm')
      .replace(/\bshaam\b/gi, '6pm')
      .replace(/\braat\b/gi, '9pm')
      .replace(/\bdawn\b/gi, '6am')
      .replace(/\bsunset\b/gi, '6pm');
    return chrono.parse(normalized);
  }, [draft]);

  const effectiveDue = useMemo(() => {
    if (pickedDate) {
      const d = new Date(pickedDate);
      if (pickedHour !== null) d.setHours(pickedHour, 0, 0, 0);
      else d.setHours(9, 0, 0, 0);
      return d.getTime();
    }
    if (parsed.length > 0) return parsed[0].start.date().getTime();
    if (view === 'today') {
      const d = new Date();
      d.setHours(18, 0, 0, 0);
      return d.getTime();
    }
    return null;
  }, [pickedDate, pickedHour, parsed, view]);

  const openList = todos.filter((t) => !t.done);
  const doneList = todos.filter((t) => t.done);
  const doneTodayCount = doneList.filter((t) => sameDay(t.updated_at, todayStart)).length;
  const todayOpenList = openList.filter(
    (t) => t.focus || (t.due_at !== null && startOfDay(new Date(t.due_at)) <= todayStart)
  );

  const todayTotal = todayOpenList.length + doneTodayCount;
  const progressRatio = todayTotal === 0 ? 0 : doneTodayCount / todayTotal;
  const ringR = 17;
  const ringC = 2 * Math.PI * ringR;

  const sections = useMemo(() => {
    if (view === 'done') {
      return doneList.length ? [{ id: 'completed', title: 'Completed', tone: 'muted', list: doneList }] : [];
    }
    if (view === 'today') {
      const overdue = todayOpenList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) < todayStart);
      const dueNow = todayOpenList.filter((t) => !t.due_at || startOfDay(new Date(t.due_at)) >= todayStart);
      const out = [];
      if (overdue.length) out.push({ id: 'overdue', title: 'Overdue', tone: 'danger', list: overdue });
      if (dueNow.length) out.push({ id: 'today', title: 'Today', tone: 'accent', list: dueNow });
      return out;
    }
    const overdue = openList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) < todayStart);
    const today = openList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) === todayStart);
    const upcoming = openList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) > todayStart);
    const anytime = openList.filter((t) => !t.due_at);
    const out = [];
    if (overdue.length) out.push({ id: 'overdue', title: 'Overdue', tone: 'danger', list: overdue });
    if (today.length) out.push({ id: 'today', title: 'Today', tone: 'accent', list: today });
    if (upcoming.length) out.push({ id: 'upcoming', title: 'Upcoming', tone: 'muted', list: upcoming });
    if (anytime.length) out.push({ id: 'anytime', title: 'Later', tone: 'muted', list: anytime });
    return out;
  }, [view, openList, doneList, todayOpenList, todayStart]);

  const handleAdd = () => {
    const raw = draft.trim();
    if (!raw) return;
    let cleanTitle = raw;
    if (parsed.length > 0 && parsed[0].text) {
      cleanTitle = raw.replace(parsed[0].text, '').replace(/\s+/g, ' ').trim() || raw;
    }
    const now = Date.now();
    onSaveTodo({
      id: crypto.randomUUID(),
      kind: 'todo',
      title: cleanTitle,
      body: '',
      due_at: effectiveDue,
      recurrence: pickedRecurrence,
      focus: view === 'today',
      done: false,
      updated_at: now,
      deleted_at: null,
      rev: 0,
      origin_device: deviceId,
    });
    setDraft('');
    setPickedDate(null);
    setPickedHour(null);
    setPickedRecurrence(null);
    setScheduleOpen(false);
  };

  const pickRelativeDay = (offsetDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    setPickedDate(d);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-[#05090c] pt-safe">
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-5">
        <header className="flex shrink-0 items-center gap-1 pb-3 pt-4">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-j-text-secondary transition-colors hover:bg-white/5 hover:text-white"
          >
            <ChevronLeftIcon className="h-6 w-6" />
          </button>
          <h1 className="text-[20px] font-semibold tracking-wide text-white">To-do List</h1>
        </header>

        {/* vn Greeting + SVG Ring */}
        <div className="flex shrink-0 items-start justify-between gap-4 px-1 pb-4">
          <div className="min-w-0">
            <h2 className="text-[19px] font-semibold leading-tight text-white">{getGreeting()}</h2>
            <p className="mt-0.5 text-[12px] text-j-text-secondary">
              {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}
              {todayOpenList.length > 0 && (
                <>
                  {' '}
                  · <span className="text-j-cyan">{todayOpenList.length} for today</span>
                </>
              )}
            </p>
          </div>
          <div className="relative h-11 w-11 shrink-0">
            <svg viewBox="0 0 40 40" className="h-full w-full -rotate-90">
              <circle cx="20" cy="20" r={ringR} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
              <circle
                cx="20"
                cy="20"
                r={ringR}
                fill="none"
                stroke="rgb(var(--j-cyan-rgb))"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringC * (1 - progressRatio)}
                className="transition-all duration-500"
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold text-white/70">
              {todayTotal === 0 ? '—' : `${doneTodayCount}/${todayTotal}`}
            </span>
          </div>
        </div>

        {/* Quick add input + schedule chips */}
        <div className="shrink-0">
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-3 py-1.5 focus-within:border-j-cyan/45">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="Add a to-do… (try “Call mom tomorrow 6pm”)"
              className="h-10 min-w-0 flex-1 bg-transparent text-[14.5px] text-white placeholder:text-white/35 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setScheduleOpen((s) => !s)}
              aria-label="Schedule"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                scheduleOpen || pickedDate || pickedRecurrence ? 'bg-j-cyan/15 text-j-cyan' : 'text-white/45 hover:text-white'
              }`}
            >
              <ClockIcon size={16} />
            </button>
            <button
              type="button"
              onClick={handleAdd}
              disabled={!draft.trim()}
              className="h-8 shrink-0 rounded-full bg-j-cyan/15 px-3.5 text-[12.5px] font-semibold text-j-cyan disabled:opacity-35"
            >
              Add
            </button>
          </div>

          {(effectiveDue || pickedRecurrence) && (draft.trim() || scheduleOpen) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 px-1 text-[11.5px]">
              {effectiveDue && (
                <span className="inline-flex items-center gap-1 rounded-full bg-j-cyan/15 px-2.5 py-0.5 font-medium text-j-cyan">
                  <ClockIcon size={11} />
                  {formatDueBadge(effectiveDue)}
                </span>
              )}
              {pickedRecurrence && (
                <span className="inline-flex items-center gap-1 rounded-full bg-j-green/15 px-2.5 py-0.5 font-medium text-j-green">
                  <RepeatIcon size={11} />
                  {formatRecurrenceLabel(pickedRecurrence)}
                </span>
              )}
            </div>
          )}

          {scheduleOpen && (
            <div className="mt-2.5 rounded-2xl border border-white/10 bg-[#0b1217] p-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => pickRelativeDay(0)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[12px] text-white/80"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => pickRelativeDay(1)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[12px] text-white/80"
                >
                  Tomorrow
                </button>
                {QUICK_HOURS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => {
                      if (!pickedDate) pickRelativeDay(0);
                      setPickedHour(q.h);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-[12px] ${
                      pickedHour === q.h
                        ? 'border-j-cyan/40 bg-j-cyan/15 text-j-cyan'
                        : 'border-white/10 bg-white/[0.04] text-white/75'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-2">
                {RECURRENCES.map((rec) => (
                  <button
                    key={rec.label}
                    type="button"
                    onClick={() => setPickedRecurrence(rec.rule)}
                    className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium ${
                      pickedRecurrence === rec.rule
                        ? 'bg-j-cyan text-black'
                        : 'bg-white/[0.05] text-white/65'
                    }`}
                  >
                    {rec.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Segmented pill selector */}
        <div className="shrink-0 pt-4">
          <div className="flex gap-1 rounded-xl border border-white/5 bg-black/25 p-1">
            {([
              { id: 'all' as const, label: 'All', count: openList.length },
              { id: 'today' as const, label: 'Today', count: todayOpenList.length },
              { id: 'done' as const, label: 'Done', count: 0 },
            ]).map((tab) => {
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={`relative flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[13px] font-semibold transition-colors ${
                    active ? 'bg-j-cyan text-black' : 'text-j-text-secondary hover:text-white'
                  }`}
                >
                  {tab.id === 'today' && <StarIcon size={12} className={active ? 'fill-black text-black' : 'text-j-cyan/70'} />}
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`min-w-[18px] rounded-full px-1.5 text-[10px] font-bold leading-[16px] ${
                        active ? 'bg-black/15 text-black' : 'bg-white/[0.07] text-white/60'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Grouped task list */}
        <div className="custom-scrollbar relative mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-28">
          {view === 'today' && todayTotal > 0 && todayOpenList.length === 0 && (
            <div className="mb-4 flex items-center gap-3 rounded-2xl border border-j-cyan/20 bg-gradient-to-br from-j-cyan/10 to-transparent px-4 py-4">
              <CheckCircle2Icon size={20} className="shrink-0 text-j-cyan" />
              <div>
                <p className="text-[14px] font-semibold text-white">Today is clear.</p>
                <p className="mt-0.5 text-[12px] text-j-text-secondary">
                  {doneTodayCount} done. Go enjoy the rest of it.
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-5">
            {sections.map((sec) => (
              <section key={sec.id}>
                <div className="sticky top-0 z-10 -mx-1 mb-1.5 flex items-baseline justify-between bg-gradient-to-b from-[#05090c] via-[#05090c]/95 to-transparent px-1 pb-2 pt-1 backdrop-blur-[2px]">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                      sec.tone === 'danger' ? 'text-red-400' : sec.tone === 'accent' ? 'text-j-cyan' : 'text-j-text-muted'
                    }`}
                  >
                    {sec.title}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {sec.list.map((t) => {
                    const overdue = !t.done && t.due_at !== null && startOfDay(new Date(t.due_at)) < todayStart;
                    return (
                      <div
                        key={t.id}
                        onClick={() => setDetailTodo(t)}
                        className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-3 transition-colors active:bg-white/[0.07]"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleTodo(t);
                          }}
                          aria-label={t.done ? 'Mark undone' : 'Mark as done'}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors ${
                            t.done ? 'border-j-cyan bg-j-cyan text-black' : 'border-white/30'
                          }`}
                        >
                          {t.done && <CheckIcon size={11} strokeWidth={3} />}
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className={`truncate text-[14.5px] ${t.done ? 'text-white/40 line-through' : 'text-white/90'}`}>
                            {t.title}
                          </div>
                          {(t.due_at || t.recurrence) && (
                            <div className="mt-0.5 flex items-center gap-2 text-[11.5px]">
                              {t.due_at && (
                                <span className={overdue ? 'font-semibold text-red-400' : 'text-white/45'}>
                                  {formatDueBadge(t.due_at)}
                                </span>
                              )}
                              {t.recurrence && (
                                <span className="inline-flex items-center gap-1 text-j-cyan/75">
                                  <RepeatIcon size={10} />
                                  {formatRecurrenceLabel(t.recurrence)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {!t.done && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSaveTodo({ ...t, focus: !t.focus, updated_at: Date.now() });
                            }}
                            aria-label="Focus today"
                            className={`p-1 ${t.focus ? 'text-j-cyan' : 'text-white/25'}`}
                          >
                            <StarIcon size={15} className={t.focus ? 'fill-j-cyan' : ''} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {sections.length === 0 && (
              <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 px-6 text-center">
                <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
                  <ListTodoIcon size={26} className="text-white/20" />
                </div>
                <p className="text-[14px] font-semibold text-white/70">
                  {view === 'today'
                    ? 'Nothing planned for today'
                    : view === 'done'
                      ? 'Nothing completed yet'
                      : 'Your list is empty'}
                </p>
                <p className="max-w-[280px] text-[12px] leading-relaxed text-j-text-muted">
                  {view === 'today'
                    ? 'Tap the star on any item to put it here — or add one above.'
                    : 'Type above and press Enter. Try “Call mom tomorrow 6pm”.'}
                </p>
              </div>
            )}

            {view === 'done' && doneList.length > 0 && (
              <button
                type="button"
                onClick={() => doneList.forEach((d) => onDeleteTodo(d))}
                className="mx-auto mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] font-medium text-j-text-muted transition-colors hover:bg-white/5 hover:text-white"
              >
                <Trash2Icon size={13} />
                Clear completed ({doneList.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Task detail modal */}
      {detailTodo && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={() => setDetailTodo(null)}>
          <div className="sheet-panel w-full max-w-lg px-5 pb-6 pt-4 pb-safe" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip mb-4" />
            <div className="flex items-center justify-between">
              <span className="micro-label">Edit To-do</span>
              <button type="button" onClick={() => setDetailTodo(null)} className="text-white/50">
                <XIcon size={18} />
              </button>
            </div>
            <input
              value={detailTodo.title}
              onChange={(e) => setDetailTodo({ ...detailTodo, title: e.target.value })}
              className="mt-3 h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-[15px] text-white focus:border-j-cyan/40 focus:outline-none"
            />
            <textarea
              value={detailTodo.body}
              onChange={(e) => setDetailTodo({ ...detailTodo, body: e.target.value })}
              placeholder="Notes…"
              rows={3}
              className="mt-2.5 w-full rounded-xl border border-white/10 bg-black/40 p-3 text-[14px] text-white/85 placeholder:text-white/30 focus:border-j-cyan/40 focus:outline-none"
            />
            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onDeleteTodo(detailTodo);
                  setDetailTodo(null);
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-5 text-[13.5px] font-medium text-red-400"
              >
                <Trash2Icon size={14} />
                Delete
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveTodo({ ...detailTodo, updated_at: Date.now() });
                  setDetailTodo(null);
                }}
                className="btn-ice h-11 flex-1 text-[14.5px]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
