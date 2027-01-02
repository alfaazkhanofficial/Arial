import React, { useMemo, useState } from 'react';
import * as chrono from 'chrono-node';
import { NoteItem } from '../types';
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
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
  { rule: null as string | null, label: 'Never' },
  { rule: 'daily', label: 'Daily' },
  { rule: 'weekdays', label: 'Weekdays' },
  { rule: 'every:1w', label: 'Weekly' },
  { rule: 'every:1m', label: 'Monthly' },
];

const WEEK_HDR = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEK_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const NUM_WORDS: Record<string, number> = {
  ek: 1, one: 1, a: 1, an: 1,
  do: 2, two: 2, teen: 3, three: 3,
  char: 4, chaar: 4, four: 4,
  paanch: 5, five: 5,
};

const WEEKDAY_TOKENS: Record<string, number> = {
  sunday: 0, sun: 0, itwar: 0,
  monday: 1, mon: 1, somwar: 1, peer: 1,
  tuesday: 2, tue: 2, tues: 2, mangal: 2, mangalwar: 2,
  wednesday: 3, wed: 3, budh: 3, budhwar: 3,
  thursday: 4, thu: 4, thurs: 4, jumeraat: 4,
  friday: 5, fri: 5, juma: 5, jumma: 5,
  saturday: 6, sat: 6, hafta: 6, sanichar: 6,
};

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function sameDay(ts: number | null | undefined, dayStart: number) {
  if (!ts) return false;
  return startOfDay(new Date(ts)) === dayStart;
}

function parseNumToken(tok?: string): number | null {
  if (!tok) return null;
  const n = Number(tok);
  if (Number.isInteger(n) && n > 0) return n;
  return NUM_WORDS[tok.toLowerCase()] ?? null;
}

function extractNaturalRecurrence(raw: string): { cleanText: string; rule: string | null } {
  let clean = raw;
  let rule: string | null = null;

  const afterRe = /(?:^|\s)(?:after\s+completion|after\s+done|complete\s+hone\s+ke\s+)?(?:after|baad)\s+(\d{1,3}|ek|do|teen|char|chaar|paanch)\s*(din|days?|hafte|hafton|weeks?|mahine|mahinay|months?)(?=\s|$)/i;
  const mAfter = clean.match(afterRe);
  if (mAfter) {
    const qty = parseNumToken(mAfter[1]) ?? 1;
    const u = mAfter[2].toLowerCase();
    const unit = u.startsWith('haft') || u.startsWith('week') ? 'w' : u.startsWith('mah') || u.startsWith('month') ? 'm' : 'd';
    rule = `after:${qty}${unit}`;
    clean = clean.replace(mAfter[0], ' ');
  }

  if (!rule) {
    const everyNRe = /(?:^|\s)(?:har|every|hr)\s+(\d{1,3}|ek|do|teen|char|chaar|paanch)\s*(din|days?|hafte|hafton|weeks?|mahine|mahinay|months?)(?=\s|$)/i;
    const mEvery = clean.match(everyNRe);
    if (mEvery) {
      const qty = parseNumToken(mEvery[1]) ?? 1;
      const u = mEvery[2].toLowerCase();
      const unit = u.startsWith('haft') || u.startsWith('week') ? 'w' : u.startsWith('mah') || u.startsWith('month') ? 'm' : 'd';
      rule = qty === 1 && unit === 'd' ? 'daily' : `every:${qty}${unit}`;
      clean = clean.replace(mEvery[0], ' ');
    }
  }

  if (!rule) {
    const wdRe = /(?:^|\s)(?:har|every|hr)\s+((?:(?:sun|sunday|itwar|mon|monday|somwar|peer|tue|tues|tuesday|mangal|mangalwar|wed|wednesday|budh|budhwar|thu|thurs|thursday|jumeraat|fri|friday|juma|jumma|sat|saturday|hafta|sanichar)(?:\s*,\s*|\s+and\s+|\s+aur\s+)?)+)(?=\s|$)/i;
    const mWd = clean.match(wdRe);
    if (mWd) {
      const tokens = mWd[1].toLowerCase().split(/[\s,]+/).filter((t) => t !== 'and' && t !== 'aur');
      const days = [...new Set(tokens.map((t) => WEEKDAY_TOKENS[t]).filter((d): d is number => d !== undefined))].sort((a, b) => a - b);
      if (days.length > 0) {
        rule = `weekly:${days.join(',')}`;
        clean = clean.replace(mWd[0], ' ');
      }
    }
  }

  if (!rule) {
    if (/(?:^|\s)(?:daily|roz|rozana|every\s+day|har\s+din)(?=\s|$)/i.test(clean)) {
      rule = 'daily';
      clean = clean.replace(/(?:^|\s)(?:daily|roz|rozana|every\s+day|har\s+din)(?=\s|$)/i, ' ');
    } else if (/(?:^|\s)(?:weekdays|every\s+weekday)(?=\s|$)/i.test(clean)) {
      rule = 'weekdays';
      clean = clean.replace(/(?:^|\s)(?:weekdays|every\s+weekday)(?=\s|$)/i, ' ');
    } else if (/(?:^|\s)(?:weekly|every\s+week|har\s+hafte)(?=\s|$)/i.test(clean)) {
      rule = 'every:1w';
      clean = clean.replace(/(?:^|\s)(?:weekly|every\s+week|har\s+hafte)(?=\s|$)/i, ' ');
    } else if (/(?:^|\s)(?:monthly|every\s+month|har\s+mahine)(?=\s|$)/i.test(clean)) {
      rule = 'every:1m';
      clean = clean.replace(/(?:^|\s)(?:monthly|every\s+month|har\s+mahine)(?=\s|$)/i, ' ');
    }
  }

  return { cleanText: clean.replace(/\s+/g, ' ').trim(), rule };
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

export function formatRecurrenceLabel(rule?: string | null) {
  if (!rule) return '';
  if (rule === 'daily') return 'Every day';
  if (rule === 'weekdays') return 'Weekdays';
  if (rule.startsWith('weekly:')) {
    const names = rule
      .slice(7)
      .split(',')
      .map((n) => WEEK_NAMES[Number(n)] || '')
      .filter(Boolean);
    return names.length ? `Every ${names.join(', ')}` : 'Weekly';
  }
  if (rule.startsWith('after:')) {
    return `${rule.slice(6)} after done`;
  }
  if (rule.startsWith('every:')) {
    const val = rule.slice(6);
    const num = parseInt(val, 10) || 1;
    const unit = val.slice(String(num).length);
    const name = unit === 'w' ? 'week' : unit === 'm' ? 'month' : unit === 'y' ? 'year' : 'day';
    return num === 1 ? `Every ${name}` : `Every ${num} ${name}s`;
  }
  return 'Repeats';
}

function getGreeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function buildMonthGrid(monthCursor: Date): Array<Date | null> {
  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<Date | null> = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export const TasksPage: React.FC<TasksPageProps> = ({ todos, deviceId, onBack, onSaveTodo, onToggleTodo, onDeleteTodo }) => {
  const [view, setView] = useState<'all' | 'today' | 'done'>('today');
  const [draft, setDraft] = useState('');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [pickedDate, setPickedDate] = useState<Date | null>(null);
  const [pickedNoDate, setPickedNoDate] = useState(false);
  const [pickedHour, setPickedHour] = useState<number | null>(null);
  const [pickedRecurrence, setPickedRecurrence] = useState<string | null>(null);

  const [detailOrig, setDetailOrig] = useState<NoteItem | null>(null);
  const [detailDraft, setDetailDraft] = useState<NoteItem | null>(null);
  const [calCursor, setCalCursor] = useState(() => new Date());

  const todayStart = startOfDay(new Date());
  const recurrenceParsed = useMemo(() => extractNaturalRecurrence(draft.trim()), [draft]);

  const parsed = useMemo(() => {
    const raw = recurrenceParsed.cleanText;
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
  }, [recurrenceParsed.cleanText]);

  const effectiveRecurrence = pickedRecurrence ?? recurrenceParsed.rule;

  const effectiveDue = useMemo(() => {
    if (pickedNoDate) return null;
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
  }, [pickedDate, pickedNoDate, pickedHour, parsed, view]);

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
      const yest = todayStart - 86400000;
      const doneToday = doneList.filter((t) => sameDay(t.updated_at, todayStart));
      const doneYest = doneList.filter((t) => sameDay(t.updated_at, yest));
      const doneEarlier = doneList.filter((t) => t.updated_at < yest);
      const out = [];
      if (doneToday.length) out.push({ id: 'done-today', title: 'Completed today', tone: 'muted', list: doneToday });
      if (doneYest.length) out.push({ id: 'done-yest', title: 'Yesterday', tone: 'muted', list: doneYest });
      if (doneEarlier.length) out.push({ id: 'done-earlier', title: 'Earlier', tone: 'muted', list: doneEarlier });
      return out;
    }
    if (view === 'today') {
      const overdue = todayOpenList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) < todayStart);
      const dueNow = todayOpenList.filter((t) => !t.due_at || startOfDay(new Date(t.due_at)) >= todayStart);
      const out = [];
      if (overdue.length) out.push({ id: 'overdue', title: 'Overdue', tone: 'danger', list: overdue });
      if (dueNow.length) out.push({ id: 'today', title: 'Today', tone: 'accent', list: dueNow });
      return out;
    }
    const dayMs = 86400000;
    const overdue = openList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) < todayStart);
    const today = openList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) === todayStart);
    const tomorrow = openList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) === todayStart + dayMs);
    const thisWeek = openList.filter((t) => {
      if (!t.due_at) return false;
      const diff = startOfDay(new Date(t.due_at)) - todayStart;
      return diff > dayMs && diff <= 7 * dayMs;
    });
    const later = openList.filter((t) => t.due_at && startOfDay(new Date(t.due_at)) - todayStart > 7 * dayMs);
    const anytime = openList.filter((t) => !t.due_at);
    const out = [];
    if (overdue.length) out.push({ id: 'overdue', title: 'Overdue', tone: 'danger', list: overdue });
    if (today.length) out.push({ id: 'today', title: 'Today', tone: 'accent', list: today });
    if (tomorrow.length) out.push({ id: 'tomorrow', title: 'Tomorrow', tone: 'muted', list: tomorrow });
    if (thisWeek.length) out.push({ id: 'week', title: 'This week', tone: 'muted', list: thisWeek });
    if (later.length) out.push({ id: 'later', title: 'Later', tone: 'muted', list: later });
    if (anytime.length) out.push({ id: 'anytime', title: 'Anytime', tone: 'muted', list: anytime });
    return out;
  }, [view, openList, doneList, todayOpenList, todayStart]);

  const handleAdd = () => {
    const baseText = recurrenceParsed.cleanText || draft.trim();
    if (!baseText) return;
    let cleanTitle = baseText;
    if (parsed.length > 0 && parsed[0].text) {
      cleanTitle = baseText.replace(parsed[0].text, '').replace(/\s+/g, ' ').trim() || baseText;
    }
    const now = Date.now();
    onSaveTodo({
      id: crypto.randomUUID(),
      kind: 'todo',
      title: cleanTitle,
      body: '',
      due_at: effectiveDue,
      recurrence: effectiveRecurrence,
      focus: view === 'today',
      done: false,
      updated_at: now,
      deleted_at: null,
      rev: 0,
      origin_device: deviceId,
    });
    setDraft('');
    setPickedDate(null);
    setPickedNoDate(false);
    setPickedHour(null);
    setPickedRecurrence(null);
    setScheduleOpen(false);
  };

  const pickRelativeDay = (offsetDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    setPickedNoDate(false);
    setPickedDate(d);
  };

  const openEditor = (item: NoteItem) => {
    setDetailOrig(item);
    setDetailDraft({ ...item });
    setCalCursor(item.due_at ? new Date(item.due_at) : new Date());
  };

  const detailDirty = Boolean(
    detailOrig &&
      detailDraft &&
      (detailOrig.title !== detailDraft.title ||
        detailOrig.body !== detailDraft.body ||
        detailOrig.due_at !== detailDraft.due_at ||
        detailOrig.recurrence !== detailDraft.recurrence ||
        Boolean(detailOrig.focus) !== Boolean(detailDraft.focus))
  );

  const monthCells = useMemo(() => buildMonthGrid(calCursor), [calCursor]);

  const detailDateSetDay = (target: Date | null) => {
    if (!detailDraft) return;
    if (!target) {
      setDetailDraft({ ...detailDraft, due_at: null });
      return;
    }
    const prev = detailDraft.due_at ? new Date(detailDraft.due_at) : null;
    const next = new Date(target.getFullYear(), target.getMonth(), target.getDate(), prev ? prev.getHours() : 9, prev ? prev.getMinutes() : 0, 0, 0);
    setDetailDraft({ ...detailDraft, due_at: next.getTime() });
  };

  const detailSetHourMin = (h: number, m = 0) => {
    if (!detailDraft) return;
    const base = detailDraft.due_at ? new Date(detailDraft.due_at) : new Date();
    base.setHours(h, m, 0, 0);
    setDetailDraft({ ...detailDraft, due_at: base.getTime() });
  };

  const toggleDetailWeeklyDay = (dow: number) => {
    if (!detailDraft) return;
    const cur = detailDraft.recurrence?.startsWith('weekly:')
      ? detailDraft.recurrence
          .slice(7)
          .split(',')
          .map(Number)
          .filter((x) => !Number.isNaN(x))
      : [dow];
    const nextSet = new Set(cur);
    if (nextSet.has(dow) && nextSet.size > 1) nextSet.delete(dow);
    else nextSet.add(dow);
    const nextRule = `weekly:${[...nextSet].sort((a, b) => a - b).join(',')}`;
    setDetailDraft({ ...detailDraft, recurrence: nextRule });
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

        {/* Quick add composer */}
        <div className="shrink-0">
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-3 py-1.5 focus-within:border-j-cyan/45">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="What needs to be done?"
              className="h-10 min-w-0 flex-1 bg-transparent text-[14.5px] text-white placeholder:text-white/35 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setScheduleOpen((s) => !s)}
              aria-label="Schedule"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                scheduleOpen || pickedDate || effectiveRecurrence ? 'bg-j-cyan/15 text-j-cyan' : 'text-white/45 hover:text-white'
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

          {(effectiveDue || effectiveRecurrence) && (draft.trim() || scheduleOpen) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 px-1 text-[11.5px]">
              {effectiveDue && (
                <span className="inline-flex items-center gap-1 rounded-full bg-j-cyan/15 px-2.5 py-0.5 font-medium text-j-cyan">
                  <ClockIcon size={11} />
                  {formatDueBadge(effectiveDue)}
                </span>
              )}
              {effectiveRecurrence && (
                <span className="inline-flex items-center gap-1 rounded-full bg-j-green/15 px-2.5 py-0.5 font-medium text-j-green">
                  <RepeatIcon size={11} />
                  {formatRecurrenceLabel(effectiveRecurrence)}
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
                <button
                  type="button"
                  onClick={() => pickRelativeDay(7)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[12px] text-white/80"
                >
                  Next week
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPickedDate(null);
                    setPickedHour(null);
                    setPickedNoDate(true);
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-[12px] ${
                    pickedNoDate ? 'border-j-cyan/40 bg-j-cyan/15 text-j-cyan' : 'border-white/10 bg-white/[0.04] text-white/60'
                  }`}
                >
                  No date
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_HOURS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => {
                      if (!pickedDate) pickRelativeDay(0);
                      setPickedHour(q.h);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[12px] ${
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
                      pickedRecurrence === rec.rule ? 'bg-j-cyan text-black' : 'bg-white/[0.05] text-white/65'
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

        {/* Grouped list */}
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
                <div className="sticky top-0 z-10 -mx-1 mb-1.5 flex items-baseline justify-between bg-gradient-to-b from-[#05090a] via-[#05090a]/95 to-transparent px-1 pb-2 pt-1 backdrop-blur-[2px]">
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
                        onClick={() => openEditor(t)}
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

      {/* Full Edit To-do Modal synced with Stonic UX */}
      {detailDraft && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
          onClick={() => {
            if (!detailDirty) {
              setDetailOrig(null);
              setDetailDraft(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit to-do"
            className="sheet-panel flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden pb-safe sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-grip" />
            <header className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3">
              <div className="flex items-center gap-2.5">
                <span className="text-[15px] font-semibold text-white">Edit to-do</span>
                <button
                  type="button"
                  onClick={() => setDetailDraft({ ...detailDraft, focus: !detailDraft.focus })}
                  aria-pressed={Boolean(detailDraft.focus)}
                  title="Show in your Today list"
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                    detailDraft.focus
                      ? 'border-j-cyan/30 bg-j-cyan/10 text-j-cyan'
                      : 'border-white/[0.08] text-j-text-secondary hover:text-white'
                  }`}
                >
                  <StarIcon size={13} className={detailDraft.focus ? 'fill-j-cyan' : ''} />
                  Today
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetailOrig(null);
                  setDetailDraft(null);
                }}
                aria-label="Close"
                className="-mr-2 rounded-full p-2 text-white/50 hover:text-white"
              >
                <XIcon size={18} />
              </button>
            </header>

            {detailDirty && (
              <div className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.07] py-2 pl-3.5 pr-2">
                <span className="flex-1 text-[13px] text-amber-100/90">You have unsaved changes.</span>
                <button
                  type="button"
                  onClick={() => {
                    if (detailOrig) setDetailDraft({ ...detailOrig });
                  }}
                  className="rounded-lg px-3 py-1.5 text-[13px] font-medium text-white/70 hover:bg-white/5 hover:text-white"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (detailDraft.title.trim()) {
                      onSaveTodo({ ...detailDraft, title: detailDraft.title.trim(), updated_at: Date.now() });
                      setDetailOrig(null);
                      setDetailDraft(null);
                    }
                  }}
                  className="rounded-lg bg-j-cyan px-3 py-1.5 text-[13px] font-semibold text-black active:scale-95"
                >
                  Save
                </button>
              </div>
            )}

            <div className="custom-scrollbar flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-white/40">To-do</label>
                <input
                  value={detailDraft.title}
                  onChange={(e) => setDetailDraft({ ...detailDraft, title: e.target.value })}
                  placeholder="What needs to be done?"
                  className="h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 text-[15px] text-white focus:border-j-cyan/40 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-white/40">Details</label>
                <textarea
                  value={detailDraft.body}
                  onChange={(e) => setDetailDraft({ ...detailDraft, body: e.target.value })}
                  placeholder="Add details, links, anything…"
                  rows={2}
                  className="w-full resize-none rounded-xl border border-white/10 bg-black/40 p-3 text-[14px] text-white/85 placeholder:text-white/30 focus:border-j-cyan/40 focus:outline-none"
                />
              </div>

              {/* Due date calendar picker */}
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Due date</span>
                  <span className="text-[12px] font-medium text-j-cyan">
                    {detailDraft.due_at ? formatDueBadge(detailDraft.due_at) : 'No date'}
                  </span>
                </div>

                <div className="mb-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => detailDateSetDay(new Date())}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[12px] text-white/80"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      detailDateSetDay(d);
                    }}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[12px] text-white/80"
                  >
                    Tomorrow
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 7);
                      detailDateSetDay(d);
                    }}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[12px] text-white/80"
                  >
                    Next week
                  </button>
                  {detailDraft.due_at && (
                    <button
                      type="button"
                      onClick={() => detailDateSetDay(null)}
                      className="rounded-lg border border-white/10 px-2.5 py-1 text-[12px] text-white/50 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="mb-2 flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => setCalCursor((c) => new Date(c.getFullYear(), c.getMonth() - 1, 1))}
                    aria-label="Previous month"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-white/60 hover:bg-white/10"
                  >
                    <ChevronLeftIcon className="h-4 w-4" />
                  </button>
                  <span className="text-[12.5px] font-semibold text-white">
                    {MONTH_NAMES[calCursor.getMonth()]} {calCursor.getFullYear()}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCalCursor((c) => new Date(c.getFullYear(), c.getMonth() + 1, 1))}
                    aria-label="Next month"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-white/60 hover:bg-white/10"
                  >
                    <ChevronRightIcon className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-medium text-white/35">
                  {WEEK_HDR.map((h, i) => (
                    <span key={i} className="py-1">{h}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {monthCells.map((cell, idx) => {
                    if (!cell) return <span key={idx} className="h-8" />;
                    const selected = detailDraft.due_at ? sameDay(detailDraft.due_at, startOfDay(cell)) : false;
                    const isToday = startOfDay(cell) === todayStart;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => detailDateSetDay(cell)}
                        className={`flex h-8 items-center justify-center rounded-lg text-[12.5px] transition-colors ${
                          selected
                            ? 'bg-j-cyan font-semibold text-black'
                            : isToday
                              ? 'border border-j-cyan/40 text-j-cyan'
                              : 'text-white/80 hover:bg-white/[0.06]'
                        }`}
                      >
                        {cell.getDate()}
                      </button>
                    );
                  })}
                </div>

                {/* Time selector */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
                  {QUICK_HOURS.map((q) => {
                    const active = detailDraft.due_at !== null && new Date(detailDraft.due_at).getHours() === q.h && new Date(detailDraft.due_at).getMinutes() === 0;
                    return (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => detailSetHourMin(q.h, 0)}
                        className={`rounded-lg border px-2.5 py-1 text-[11.5px] ${
                          active ? 'border-j-cyan/40 bg-j-cyan/15 text-j-cyan' : 'border-white/10 bg-white/[0.04] text-white/75'
                        }`}
                      >
                        {q.label}
                      </button>
                    );
                  })}
                  <input
                    type="time"
                    value={
                      detailDraft.due_at
                        ? `${String(new Date(detailDraft.due_at).getHours()).padStart(2, '0')}:${String(new Date(detailDraft.due_at).getMinutes()).padStart(2, '0')}`
                        : ''
                    }
                    onChange={(e) => {
                      const [hh, mm] = e.target.value.split(':').map(Number);
                      if (Number.isFinite(hh)) detailSetHourMin(hh, mm || 0);
                    }}
                    className="h-7 rounded-lg border border-white/10 bg-black/40 px-2 text-[12px] text-white"
                  />
                </div>
              </div>

              {/* Recurrence selector */}
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Repeat</span>
                  {detailDraft.recurrence && (
                    <span className="text-[12px] font-medium text-j-green">
                      {formatRecurrenceLabel(detailDraft.recurrence)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { rule: null as string | null, label: 'Never' },
                    { rule: 'daily', label: 'Daily' },
                    { rule: 'weekdays', label: 'Weekdays' },
                    { rule: `weekly:${new Date(detailDraft.due_at || Date.now()).getDay()}`, label: 'Weekly' },
                    { rule: 'every:1m', label: 'Monthly' },
                    { rule: 'after:3d', label: '3d after done' },
                  ].map((opt) => {
                    const isWeekly = opt.rule?.startsWith('weekly:');
                    const active = isWeekly
                      ? Boolean(detailDraft.recurrence?.startsWith('weekly:'))
                      : (detailDraft.recurrence ?? null) === opt.rule;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setDetailDraft({ ...detailDraft, recurrence: opt.rule })}
                        className={`rounded-lg px-2.5 py-1.5 text-[12px] font-medium ${
                          active ? 'bg-j-cyan text-black' : 'bg-white/[0.05] text-white/70'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {detailDraft.recurrence?.startsWith('weekly:') && (
                  <div className="mt-2.5 flex gap-1.5">
                    {WEEK_HDR.map((lbl, dow) => {
                      const active = detailDraft.recurrence!.slice(7).split(',').map(Number).includes(dow);
                      return (
                        <button
                          key={dow}
                          type="button"
                          onClick={() => toggleDetailWeeklyDay(dow)}
                          className={`flex h-8 flex-1 items-center justify-center rounded-lg text-[12px] font-medium ${
                            active ? 'bg-j-cyan/20 text-j-cyan ring-1 ring-j-cyan/35' : 'bg-white/[0.04] text-white/50'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex gap-2.5 pb-2">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTodo(detailDraft);
                    setDetailOrig(null);
                    setDetailDraft(null);
                  }}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-5 text-[13.5px] font-medium text-red-400"
                >
                  <Trash2Icon size={14} />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSaveTodo({ ...detailDraft, title: detailDraft.title.trim() || detailDraft.title, updated_at: Date.now() });
                    setDetailOrig(null);
                    setDetailDraft(null);
                  }}
                  className="btn-ice h-11 flex-1 text-[14.5px]"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
