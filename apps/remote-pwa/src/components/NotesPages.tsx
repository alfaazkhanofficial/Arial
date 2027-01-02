import React, { useMemo, useRef, useState } from 'react';
import { NoteItem } from '../types';
import {
  CheckIcon,
  ChevronLeftIcon,
  CopyIcon,
  EllipsisIcon,
  FileTextIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  ShareIcon,
  Trash2Icon,
} from './Icons';

function noteHeadline(n: NoteItem) {
  const t = (n.title || '').trim();
  if (t) return t;
  const first = (n.body || '')
    .split('\n')
    .map((s) => s.trim())
    .find(Boolean);
  return first ? (first.length > 120 ? `${first.slice(0, 120)}…` : first) : 'New note';
}

function notePreview(n: NoteItem) {
  let raw = n.body || '';
  if (!n.title.trim()) {
    const lines = raw.split('\n');
    const firstIdx = lines.findIndex((s) => s.trim() !== '');
    raw = firstIdx === -1 ? '' : lines.slice(firstIdx + 1).join('\n');
  }
  const clean = raw.replace(/\s+/g, ' ').trim();
  return clean.length > 140 ? `${clean.slice(0, 140)}…` : clean;
}

function fmtRelTime(ts: number) {
  const now = new Date();
  const d = new Date(ts);
  const dayMs = 86400000;
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((todayStart - dStart) / dayMs);
  if (diff <= 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

interface NotesPageProps {
  notes: NoteItem[];
  offline?: boolean;
  onBack: () => void;
  onNewNote: () => void;
  onOpenNote: (n: NoteItem) => void;
}

export const NotesPage: React.FC<NotesPageProps> = ({ notes, offline = false, onBack, onNewNote, onOpenNote }) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const base = [...notes].sort((a, b) =>
      Boolean(a.pinned) !== Boolean(b.pinned) ? (a.pinned ? -1 : 1) : b.updated_at - a.updated_at
    );
    if (!terms.length) return base;
    return base.filter((n) => {
      const hay = `${n.title}\n${n.body}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [notes, query]);

  const groups = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 86400000;
    const pinned: NoteItem[] = [];
    const today: NoteItem[] = [];
    const yesterday: NoteItem[] = [];
    const week: NoteItem[] = [];
    const month: NoteItem[] = [];
    const monthly = new Map<string, { id: string; title: string; list: NoteItem[] }>();

    for (const n of filtered) {
      if (n.pinned) {
        pinned.push(n);
        continue;
      }
      const d = new Date(n.updated_at);
      const nStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const diff = Math.max(0, Math.round((todayStart - nStart) / dayMs));
      if (diff === 0) today.push(n);
      else if (diff === 1) yesterday.push(n);
      else if (diff <= 7) week.push(n);
      else if (diff <= 30) month.push(n);
      else {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        let grp = monthly.get(key);
        if (!grp) {
          grp = { id: key, title: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), list: [] };
          monthly.set(key, grp);
        }
        grp.list.push(n);
      }
    }
    return [
      { id: 'pinned', title: 'Pinned', list: pinned },
      { id: 'today', title: 'Today', list: today },
      { id: 'yesterday', title: 'Yesterday', list: yesterday },
      { id: 'week', title: 'Previous 7 days', list: week },
      { id: 'month', title: 'Previous 30 days', list: month },
      ...monthly.values(),
    ].filter((g) => g.list.length > 0);
  }, [filtered]);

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
          <h1 className="text-[20px] font-semibold tracking-wide text-white">Notes</h1>
          {notes.length > 0 && (
            <span className="ml-auto font-mono text-[11px] text-j-text-muted">
              {notes.length} {notes.length === 1 ? 'note' : 'notes'}
            </span>
          )}
          <button
            type="button"
            onClick={onNewNote}
            className="ml-3 flex h-8 items-center gap-1 rounded-full bg-j-cyan/10 pl-2.5 pr-3 text-[12px] font-semibold text-j-cyan active:bg-j-cyan/20"
          >
            <PlusIcon size={13} strokeWidth={2.6} />
            New
          </button>
        </header>

        <label className="relative flex shrink-0 items-center">
          <SearchIcon size={16} className="pointer-events-none absolute left-3.5 text-white/30" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes"
            className="h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-4 text-[14px] text-white placeholder:text-white/30 focus:border-j-cyan/40 focus:outline-none"
          />
        </label>

        <div className="custom-scrollbar mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-24">
          {groups.length > 0 ? (
            <div className="space-y-5">
              {groups.map((grp) => (
                <section key={grp.id}>
                  <h2 className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-j-text-muted">
                    {grp.title}
                  </h2>
                  <div className="space-y-2">
                    {grp.list.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => onOpenNote(n)}
                        className="flex w-full flex-col gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3.5 text-left transition-colors active:bg-white/[0.07]"
                      >
                        <div className="flex items-baseline gap-2 text-[13px] leading-snug">
                          <span className="shrink-0 font-medium text-j-text-secondary">{fmtRelTime(n.updated_at)}</span>
                          <span className="line-clamp-2 min-w-0 flex-1 text-white/45">
                            {notePreview(n) || <span className="italic text-white/25">No additional text</span>}
                          </span>
                          {offline && <span className="shrink-0 text-[10.5px] text-amber-300/70">Local</span>}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
                {query.trim() ? (
                  <SearchIcon size={26} className="text-white/20" />
                ) : (
                  <FileTextIcon size={26} className="text-white/20" />
                )}
              </div>
              {query.trim() ? (
                <>
                  <p className="text-[14px] font-semibold text-white/70">No notes match &ldquo;{query.trim()}&rdquo;</p>
                  <p className="max-w-[280px] text-[12px] leading-relaxed text-j-text-muted">Try a different word.</p>
                </>
              ) : (
                <>
                  <p className="text-[14px] font-semibold text-white/70">Your notebook is empty</p>
                  <p className="max-w-[280px] text-[12px] leading-relaxed text-j-text-muted">
                    Ideas, plans, rough thoughts — anything you want to keep.
                  </p>
                  <button
                    type="button"
                    onClick={onNewNote}
                    className="mt-1 rounded-lg px-3 py-2 text-[13px] font-semibold text-j-cyan transition-colors hover:bg-j-cyan/10"
                  >
                    Write your first note
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface NoteEditorPageProps {
  note: NoteItem;
  onBack: () => void;
  onSave: (note: NoteItem) => void;
  onDelete: (note: NoteItem) => void;
}

export const NoteEditorPage: React.FC<NoteEditorPageProps> = ({ note, onBack, onSave, onDelete }) => {
  const initialCombined = note.title ? (note.body ? `${note.title}\n${note.body}` : note.title) : note.body;
  const [content, setContent] = useState(initialCombined);
  const [pinned, setPinned] = useState(Boolean(note.pinned));
  const [menuOpen, setMenuOpen] = useState(false);
  const [flash, setFlash] = useState('');
  const [editing, setEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const words = useMemo(() => content.match(/\S+/g)?.length ?? 0, [content]);

  const splitTitleBody = (raw: string) => {
    const idx = raw.indexOf('\n');
    const first = idx === -1 ? raw : raw.slice(0, idx);
    if (!first.trim() || first.length > 300) return { title: '', body: raw };
    return { title: first, body: idx === -1 ? '' : raw.slice(idx + 1) };
  };

  const commitSave = (raw: string, nextPinned: boolean) => {
    const { title, body } = splitTitleBody(raw);
    if (!title.trim() && !body.trim()) return;
    onSave({ ...note, title, body, pinned: nextPinned, updated_at: Date.now() });
  };

  const handleBack = () => {
    commitSave(content, pinned);
    onBack();
  };

  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    commitSave(content, next);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-[#05090c] pt-safe">
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-5">
        <header className="relative flex h-14 shrink-0 items-center">
          <button
            type="button"
            onClick={handleBack}
            className="-ml-2 flex h-10 items-center gap-0.5 rounded-full pl-1 pr-3 text-[15px] font-medium text-j-cyan transition-colors hover:bg-white/5"
          >
            <ChevronLeftIcon className="h-6 w-6" />
            Notes
          </button>

          <div className="ml-auto flex items-center gap-1">
            <span className="mr-1 flex items-center gap-1 whitespace-nowrap text-[12px] font-medium text-j-text-muted">
              {flash ? (
                flash
              ) : (
                <>
                  <CheckIcon size={12} strokeWidth={2.6} className="text-j-cyan" />
                  Saved
                </>
              )}
            </span>

            {editing ? (
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  commitSave(content, pinned);
                  textareaRef.current?.blur();
                  setEditing(false);
                }}
                className="ml-1 rounded-full px-3 py-1.5 text-[14px] font-semibold text-j-cyan transition-colors hover:bg-j-cyan/10"
              >
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={togglePin}
                  aria-label={pinned ? 'Unpin note' : 'Pin note'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/5 ${
                    pinned ? 'text-j-cyan' : 'text-j-text-secondary hover:text-white'
                  }`}
                >
                  <PinIcon size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-label="More"
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/5 ${
                    menuOpen ? 'text-j-cyan' : 'text-j-text-secondary hover:text-white'
                  }`}
                >
                  <EllipsisIcon size={18} />
                </button>
              </>
            )}
          </div>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden="true" />
              <div
                role="menu"
                className="absolute right-0 top-full z-50 w-52 origin-top-right overflow-hidden rounded-xl border border-white/10 bg-[#101a1e]/95 py-1 shadow-[0_12px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    if (navigator.share) {
                      navigator.share({ text: content }).catch(() => {});
                    } else {
                      navigator.clipboard?.writeText(content).catch(() => {});
                      setFlash('Copied');
                      setTimeout(() => setFlash(''), 1500);
                    }
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] text-white/85 transition-colors hover:bg-white/[0.06]"
                >
                  <ShareIcon size={16} className="text-white/50" />
                  Share
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    navigator.clipboard?.writeText(content).catch(() => {});
                    setFlash(content.trim() ? 'Copied' : 'Nothing to copy');
                    setTimeout(() => setFlash(''), 1500);
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] text-white/85 transition-colors hover:bg-white/[0.06]"
                >
                  <CopyIcon size={16} className="text-white/50" />
                  Copy text
                </button>
                <div className="my-1 h-px bg-white/[0.06]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete(note);
                    onBack();
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] text-red-400 transition-colors hover:bg-white/[0.06]"
                >
                  <Trash2Icon size={16} className="text-red-400" />
                  Delete note
                </button>
              </div>
            </>
          )}
        </header>

        <div
          className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pb-40"
          onFocus={() => setEditing(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setEditing(false);
              commitSave(content, pinned);
            }
          }}
        >
          <p className="mb-3 mt-1 text-center font-mono text-[11px] text-j-text-muted">
            {fmtRelTime(note.updated_at)}
            {words > 0 && ` · ${words} ${words === 1 ? 'word' : 'words'}`}
          </p>
          <textarea
            ref={textareaRef}
            value={content}
            maxLength={100000}
            placeholder={'Start writing…\n\nThe first line becomes the title.'}
            aria-label="Note"
            autoCapitalize="sentences"
            spellCheck
            onChange={(e) => {
              const v = e.target.value;
              setContent(v);
              commitSave(v, pinned);
            }}
            className="block min-h-[55vh] w-full resize-none bg-transparent text-[17px] leading-[28px] text-white/90 placeholder:text-white/25 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};
