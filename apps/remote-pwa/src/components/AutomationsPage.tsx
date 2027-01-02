import React, { useState } from 'react';
import { RoutineItem } from '../types';
import type { PairedPcRecord } from '../lib/crypto';
import { WorkerRemindersSection } from './WorkerRemindersSection';
import { MarkdownText } from './MarkdownText';
import {
  ChevronLeftIcon,
  ClockIcon,
  EllipsisIcon,
  FileTextIcon,
  ListTodoIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
  ZapIcon,
} from './Icons';

interface RoutineTemplate {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  schedule: 'daily' | 'weekly';
  runTime: string;
  weekday: number;
  prompt: string;
}

const TEMPLATES: RoutineTemplate[] = [
  {
    id: 'market-watch',
    name: 'Market Watch',
    tagline: 'How your watchlist is doing — daily at 2 PM',
    accent: 'text-j-cyan',
    schedule: 'daily',
    runTime: '14:00',
    weekday: 1,
    prompt:
      'Track these for me: BTC, ETH, NVDA, TSLA.\n\nFor each: the current price, the move today in percent, and the key reason driving that move.',
  },
  {
    id: 'daily-brief',
    name: 'Morning Brief',
    tagline: 'Top priorities, weather and headline digest — 9 AM',
    accent: 'text-j-green',
    schedule: 'daily',
    runTime: '09:00',
    weekday: 1,
    prompt:
      'Give me a concise morning briefing: my schedule for today, key news updates, and one actionable focus item.',
  },
  {
    id: 'daily-planner',
    name: 'Daily Planner',
    tagline: 'A realistic plan for today, every morning at 8:30',
    accent: 'text-j-cyan',
    schedule: 'daily',
    runTime: '08:30',
    weekday: 1,
    prompt:
      'Build me a realistic plan for today from my open tasks. Pick the 3 things that actually matter today and suggest a rough time block for each.',
  },
  {
    id: 'weekly-review',
    name: 'Weekly Review',
    tagline: 'Week in review: what shipped, what slipped — Friday 5 PM',
    accent: 'text-j-green',
    schedule: 'weekly',
    runTime: '17:00',
    weekday: 5,
    prompt:
      'Write my weekly review: what finished this week, what is still open, and the 3 priorities for next week.',
  },
  {
    id: 'language-practice',
    name: 'Language Practice',
    tagline: 'One short lesson a day — 7 PM',
    accent: 'text-purple-400',
    schedule: 'daily',
    runTime: '19:00',
    weekday: 1,
    prompt:
      'Give me a short 5-minute daily language lesson with 5 useful words, one grammar point, and three practice sentences.',
  },
];

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_ROUTINES = 12;

function formatTime12(hhmm: string) {
  const [hh, mm] = hhmm.split(':').map(Number);
  if (!Number.isFinite(hh)) return hhmm;
  const ap = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm || 0).padStart(2, '0')} ${ap}`;
}

interface AutomationsPageProps {
  routines: RoutineItem[];
  pairedPc: PairedPcRecord | null;
  onBack: () => void;
  onSaveRoutine: (r: RoutineItem) => void;
  onDeleteRoutine: (id: string) => void;
  onRunRoutine?: (r: RoutineItem) => void;
}

export const AutomationsPage: React.FC<AutomationsPageProps> = ({
  routines,
  pairedPc,
  onBack,
  onSaveRoutine,
  onDeleteRoutine,
  onRunRoutine,
}) => {
  const [menuId, setMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [historyRoutine, setHistoryRoutine] = useState<RoutineItem | null>(null);
  const [editor, setEditor] = useState<{
    id: string | null;
    name: string;
    prompt: string;
    schedule: 'daily' | 'weekly';
    runTime: string;
    weekday: number;
    templateId?: string;
  } | null>(null);

  const canAddMore = routines.length < MAX_ROUTINES;

  const openNew = (tpl?: RoutineTemplate) => {
    setEditor({
      id: null,
      name: tpl?.name || '',
      prompt: tpl?.prompt || '',
      schedule: tpl?.schedule || 'daily',
      runTime: tpl?.runTime || '09:00',
      weekday: tpl?.weekday ?? 1,
      templateId: tpl?.id || 'custom',
    });
  };

  const openEdit = (r: RoutineItem) => {
    setMenuId(null);
    setEditor({
      id: r.id,
      name: r.name,
      prompt: r.prompt,
      schedule: r.schedule,
      runTime: r.runTime,
      weekday: r.weekday ?? 1,
      templateId: r.templateId,
    });
  };

  const saveEditor = () => {
    if (!editor || !editor.name.trim() || !editor.prompt.trim()) return;
    const existing = editor.id ? routines.find((x) => x.id === editor.id) : null;
    onSaveRoutine({
      id: editor.id || crypto.randomUUID(),
      name: editor.name.trim().slice(0, 80),
      prompt: editor.prompt.trim(),
      schedule: editor.schedule,
      runTime: editor.runTime || '09:00',
      weekday: editor.weekday,
      status: existing?.status || 'active',
      templateId: editor.templateId || 'custom',
      lastRunAt: existing?.lastRunAt ?? null,
    });
    setEditor(null);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col overflow-y-auto overflow-x-hidden bg-[#05090c] custom-scrollbar pt-safe">
      <div className="mx-auto flex w-full max-w-4xl flex-col">
        <div className="sticky top-0 z-20 bg-[#05090a]/95 px-5 pb-4 pt-4 backdrop-blur-xl">
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-j-text-secondary transition-colors hover:bg-white/5 hover:text-white"
              >
                <ChevronLeftIcon className="h-6 w-6" />
              </button>
              <h1 className="text-[24px] font-semibold tracking-tight text-white">Routines</h1>
            </div>
            <button
              type="button"
              onClick={() => canAddMore && openNew()}
              disabled={!canAddMore}
              className="flex h-9 items-center justify-center rounded-full border border-j-cyan/30 bg-j-cyan/10 px-5 text-[13px] font-medium text-j-cyan transition-all hover:bg-j-cyan/20 disabled:opacity-30"
            >
              + New
            </button>
          </header>
        </div>

        <div className="flex flex-col px-5 pb-24 pt-2">
          {routines.length > 0 ? (
            <section className="space-y-3">
              {routines.map((r) => {
                const paused = r.status === 'paused';
                const schedLabel =
                  r.schedule === 'daily'
                    ? `Daily at ${formatTime12(r.runTime)}`
                    : `Every ${WEEKDAY_NAMES[r.weekday] || 'Mon'} at ${formatTime12(r.runTime)}`;
                return (
                  <div
                    key={r.id}
                    className="overflow-hidden rounded-[20px] border border-white/[0.05] bg-[#0a0f12] transition-colors hover:bg-[#0e1418]"
                  >
                    <div className="flex items-center gap-4 p-4">
                      <span
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                          paused
                            ? 'border-white/5 bg-white/[0.02] text-j-text-muted'
                            : 'border-j-cyan/20 bg-j-cyan/10 text-j-cyan'
                        }`}
                      >
                        <ZapIcon className="h-[22px] w-[22px]" strokeWidth={1.5} />
                      </span>
                      <button type="button" onClick={() => setHistoryRoutine(r)} className="min-w-0 flex-1 text-left">
                        <span
                          className={`block truncate text-[16px] font-medium tracking-tight ${
                            paused ? 'text-j-text-secondary' : 'text-white'
                          }`}
                        >
                          {r.name}
                        </span>
                        <span className="mt-1 block truncate text-[13px] text-j-text-muted">
                          {schedLabel}
                          {(r.runCount || r.runs?.length) ? ` · ${r.runCount || r.runs?.length} runs` : ''}
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <div
                          className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium sm:flex ${
                            paused
                              ? 'border-white/10 bg-white/5 text-j-text-secondary'
                              : 'border-j-cyan/30 bg-j-cyan/10 text-j-cyan'
                          }`}
                        >
                          {paused ? <PauseIcon className="h-3 w-3" /> : <PlayIcon className="h-3 w-3" />}
                          {paused ? 'Paused' : 'Active'}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuId(menuId === r.id ? null : r.id);
                            setConfirmDeleteId(null);
                          }}
                          aria-label="Options"
                          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/5 bg-white/[0.02] text-j-text-muted transition-colors hover:bg-white/10 hover:text-white"
                        >
                          <EllipsisIcon className="h-5 w-5" />
                        </button>
                      </div>
                    </div>

                    {menuId === r.id && (
                      <div className="flex overflow-hidden border-t border-white/[0.06] bg-[#05080a]">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuId(null);
                            setHistoryRoutine(r);
                          }}
                          className="flex flex-1 items-center justify-center gap-1.5 py-3.5 text-[13px] font-medium text-white/80 active:bg-white/[0.04]"
                        >
                          <FileTextIcon className="h-[15px] w-[15px]" strokeWidth={1.75} />
                          Results
                        </button>
                        {onRunRoutine && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuId(null);
                              onRunRoutine(r);
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 py-3.5 text-[13px] font-medium text-j-cyan active:bg-white/[0.04]"
                          >
                            <ZapIcon className="h-[15px] w-[15px]" strokeWidth={1.75} />
                            Run
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="flex flex-1 items-center justify-center gap-1.5 py-3.5 text-[13px] font-medium text-j-text-secondary active:bg-white/[0.04]"
                        >
                          <PencilIcon className="h-[15px] w-[15px]" strokeWidth={1.75} />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuId(null);
                            onSaveRoutine({ ...r, status: paused ? 'active' : 'paused' });
                          }}
                          className="flex flex-1 items-center justify-center gap-1.5 py-3.5 text-[13px] font-medium text-j-text-secondary active:bg-white/[0.04]"
                        >
                          {paused ? (
                            <PlayIcon className="h-[15px] w-[15px]" strokeWidth={1.75} />
                          ) : (
                            <PauseIcon className="h-[15px] w-[15px]" strokeWidth={1.75} />
                          )}
                          {paused ? 'Resume' : 'Pause'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirmDeleteId === r.id) {
                              setConfirmDeleteId(null);
                              setMenuId(null);
                              onDeleteRoutine(r.id);
                            } else {
                              setConfirmDeleteId(r.id);
                            }
                          }}
                          className="flex flex-1 items-center justify-center gap-1.5 py-3.5 text-[13px] font-medium text-red-400 active:bg-white/[0.04]"
                        >
                          <Trash2Icon className="h-[15px] w-[15px]" strokeWidth={1.75} />
                          {confirmDeleteId === r.id ? 'Sure?' : 'Delete'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/[0.08] px-5 py-8 text-center">
              <p className="text-[14px] text-j-text-secondary">No routines yet</p>
              <p className="mx-auto mt-2 max-w-[280px] text-[12px] leading-relaxed text-j-text-muted">
                Pick one below. It runs automatically on your PC at the time you set.
              </p>
            </div>
          )}

          <WorkerRemindersSection pairedPc={pairedPc} />

          <section className="mt-10">
            <div className="mb-4 flex items-center">
              <span className="text-[17px] font-semibold tracking-tight text-white">Suggested</span>
            </div>
            <div className="space-y-3">
              {TEMPLATES.map((tpl) => {
                const TIcon = tpl.id === 'daily-planner' ? ListTodoIcon : SparklesIcon;
                const sched =
                  tpl.schedule === 'daily'
                    ? `Daily at ${formatTime12(tpl.runTime)}`
                    : `Weekly at ${formatTime12(tpl.runTime)}`;
                return (
                  <div
                    key={tpl.id}
                    className="relative flex w-full flex-col gap-3 overflow-hidden rounded-[20px] border border-white/[0.05] bg-[#151515] p-5 text-left"
                  >
                    <div className="flex items-start justify-between">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.03] ${tpl.accent}`}
                      >
                        <TIcon className="h-[22px] w-[22px]" strokeWidth={1.5} />
                      </span>
                      <button
                        type="button"
                        onClick={() => openNew(tpl)}
                        disabled={!canAddMore}
                        className="flex h-[34px] items-center justify-center rounded-full border border-white/[0.12] px-5 text-[13px] font-medium text-white transition-colors hover:bg-white/5 active:bg-white/10 disabled:opacity-30"
                      >
                        Add
                      </button>
                    </div>
                    <div className="mt-1">
                      <h3 className="text-[16.5px] font-semibold tracking-tight text-white">{tpl.name}</h3>
                      <p className="mt-1.5 pr-4 text-[13.5px] leading-[1.4] text-j-text-muted">{tpl.tagline}</p>
                    </div>
                    <div className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-j-text-muted/80">
                      <ClockIcon className="h-3.5 w-3.5 text-j-text-muted/60" />
                      {sched}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Past results bottom sheet */}
      {historyRoutine && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
          onClick={() => setHistoryRoutine(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`${historyRoutine.name} — past results`}
            className="flex h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border-t border-j-steel/60 bg-[#0b1217] pb-safe sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
              <div className="min-w-0">
                <p className="truncate text-[17px] font-semibold text-white">{historyRoutine.name}</p>
                <p className="mt-0.5 text-[12px] text-j-text-muted">
                  {(historyRoutine.runCount || historyRoutine.runs?.length || 0) === 0
                    ? 'Not run yet'
                    : `${historyRoutine.runCount || historyRoutine.runs?.length} completed`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryRoutine(null)}
                aria-label="Close"
                className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-j-text-secondary active:bg-white/5"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </header>

            <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto px-5 py-5 pb-24">
              {(!historyRoutine.runs || historyRoutine.runs.length === 0) ? (
                <div className="flex flex-col items-center py-12 text-center">
                  <ClockIcon className="h-9 w-9 text-white/20" />
                  <p className="mt-3 text-[14px] font-medium text-white/70">No runs yet</p>
                  <p className="mt-1 max-w-[260px] text-[12.5px] leading-relaxed text-j-text-muted">
                    The first one arrives at the time you set. A copy is saved here too.
                  </p>
                  {onRunRoutine && (
                    <button
                      type="button"
                      onClick={() => {
                        onRunRoutine(historyRoutine);
                        setHistoryRoutine(null);
                      }}
                      className="btn-ice mt-5 h-10 px-5 text-[13.5px]"
                    >
                      Run now
                    </button>
                  )}
                </div>
              ) : (
                historyRoutine.runs.map((run) => (
                  <article key={run.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                    <div className="mb-2 flex items-center justify-between gap-2 text-[12px]">
                      <span className={run.status === 'failed' ? 'font-semibold text-red-400' : 'font-semibold text-j-cyan'}>
                        {run.status === 'failed' ? 'Failed' : 'Completed'}
                      </span>
                      <span className="font-mono text-white/45">
                        {new Date(run.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                      </span>
                    </div>
                    {run.error ? (
                      <p className="text-[13.5px] text-red-300">{run.error}</p>
                    ) : (
                      <MarkdownText text={run.text || ''} />
                    )}
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Create / Edit Routine Modal */}
      {editor && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" onClick={() => setEditor(null)}>
          <div
            className="sheet-panel max-h-[90vh] w-full max-w-lg overflow-y-auto px-5 pb-6 pt-5 pb-safe sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold text-white">{editor.id ? 'Edit Routine' : 'New Routine'}</h2>
              <button
                type="button"
                onClick={() => setEditor(null)}
                aria-label="Close"
                className="-mr-2 rounded-full p-2 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
              >
                <XIcon size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-wider text-white/45">Name</label>
                <input
                  value={editor.name}
                  onChange={(e) => setEditor({ ...editor, name: e.target.value.slice(0, 80) })}
                  placeholder="Morning Brief"
                  className="h-12 w-full rounded-xl border border-white/10 bg-black/40 px-4 text-[15px] text-j-text-primary outline-none placeholder:text-j-text-muted focus:border-j-cyan/50 focus:ring-1 focus:ring-j-cyan/30"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-wider text-white/45">Schedule</label>
                <div className="flex gap-2">
                  {(['daily', 'weekly'] as const).map((sched) => (
                    <button
                      key={sched}
                      type="button"
                      onClick={() => setEditor({ ...editor, schedule: sched })}
                      className={`h-11 flex-1 rounded-xl border text-[14px] font-medium capitalize transition-colors ${
                        editor.schedule === sched
                          ? 'border-j-cyan/40 bg-j-cyan/15 text-j-cyan'
                          : 'border-white/10 bg-white/[0.03] text-white/70'
                      }`}
                    >
                      {sched}
                    </button>
                  ))}
                  <input
                    type="time"
                    value={editor.runTime}
                    onChange={(e) => setEditor({ ...editor, runTime: e.target.value || '09:00' })}
                    className="h-11 shrink-0 rounded-xl border border-white/10 bg-black/40 px-3 text-[15px] text-j-text-primary outline-none focus:border-j-cyan/50"
                  />
                </div>

                {editor.schedule === 'weekly' && (
                  <div className="mt-3 flex gap-1.5">
                    {WEEKDAYS.map((day, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEditor({ ...editor, weekday: idx })}
                        className={`h-10 flex-1 rounded-lg text-[12px] font-medium transition-colors ${
                          editor.weekday === idx
                            ? 'bg-j-cyan/15 text-j-cyan ring-1 ring-j-cyan/30'
                            : 'bg-white/[0.03] text-j-text-muted active:bg-white/[0.07]'
                        }`}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-wider text-white/45">
                  Instructions
                </label>
                <textarea
                  rows={5}
                  value={editor.prompt}
                  onChange={(e) => setEditor({ ...editor, prompt: e.target.value })}
                  placeholder="Write what ARIAL should prepare or send you at that time..."
                  className="w-full rounded-xl border border-white/10 bg-black/40 p-3.5 text-[14px] leading-relaxed text-white placeholder:text-white/30 focus:border-j-cyan/50 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={saveEditor}
                disabled={!editor.name.trim() || !editor.prompt.trim()}
                className="btn-ice h-[50px] w-full text-[15px]"
              >
                Save Routine
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
