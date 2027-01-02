import React, { useEffect, useRef, useState } from 'react';
import { ChatMessage, PendingAttachment } from '../types';
import { MarkdownText } from './MarkdownText';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CameraIcon,
  CheckIcon,
  ChevronLeftIcon,
  CopyIcon,
  FileTextIcon,
  ImageIcon,
  MicIcon,
  PaperclipIcon,
  PhoneIcon,
  PlusIcon,
  RefreshCwIcon,
  XIcon,
} from './Icons';

interface ChatPageProps {
  charName: string;
  pcOnline: boolean;
  toolStatus: string;
  askingReason?: string | null;
  messages: ChatMessage[];
  historyItems: Array<{ id: string; title: string; updatedAt: number }>;
  pendingAttachments: PendingAttachment[];
  onBack: () => void;
  onStartCall: () => void;
  onNewChat: () => void;
  onLoadHistory: (conversationId: string) => void;
  onSendMessage: (text: string, files: PendingAttachment[]) => Promise<void>;
  onStopGenerating?: () => void;
  onAddAttachments: (files: FileList, kind: 'image' | 'document') => void;
  onRemoveAttachment: (id: string) => void;
  onRetryAttachment?: (id: string) => void;
}

const MAX_CHARS = 4000;

function formatMsgTime(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const ChatPage: React.FC<ChatPageProps> = ({
  charName,
  pcOnline,
  toolStatus,
  askingReason = null,
  messages,
  historyItems,
  pendingAttachments,
  onBack,
  onStartCall,
  onNewChat,
  onLoadHistory,
  onSendMessage,
  onStopGenerating,
  onAddAttachments,
  onRemoveAttachment,
  onRetryAttachment,
}) => {
  const [draft, setDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const streaming = messages.some((m) => m.streaming);
  const busy = Boolean(toolStatus) || streaming || Boolean(askingReason);
  const statusText = !pcOnline
    ? 'PC offline'
    : askingReason
      ? `Waiting for your OK · ${askingReason}`
      : toolStatus
        ? `Working · ${toolStatus}`
        : streaming
          ? 'Typing…'
          : 'Online on your PC';

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 132)}px`;
  }, [draft]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist < 140) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length, messages[messages.length - 1]?.text]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 180);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const validAttachments = pendingAttachments.filter((a) => a.state !== 'failed');
  const hasUploading = pendingAttachments.some((a) => a.state === 'preparing' || a.state === 'uploading');
  const canSend = (draft.trim().length > 0 || validAttachments.length > 0) && draft.length <= MAX_CHARS && !hasUploading;

  const submit = async () => {
    if (!canSend) return;
    const txt = draft.trim();
    const atts = [...validAttachments];
    setDraft('');
    setMenuOpen(false);
    await onSendMessage(txt, atts);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#05090c]">
      <header className="relative z-20 shrink-0 border-b border-white/[0.06] bg-[#05090c]/80 pt-safe backdrop-blur-xl">
        <div className="mx-auto flex h-[60px] w-full max-w-[40rem] items-center gap-1 px-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors active:bg-white/[0.08]"
          >
            <ChevronLeftIcon className="h-6 w-6" />
          </button>

          <div className="relative shrink-0">
            <div className="flex h-[38px] w-[38px] items-center justify-center overflow-hidden rounded-full bg-[#071116] font-display text-[17px] font-semibold uppercase tracking-wider text-j-cyan ring-1 ring-j-cyan/30">
              {charName.slice(0, 1)}
            </div>
            <span
              aria-hidden="true"
              className={`absolute -bottom-px -right-px h-3 w-3 rounded-full ring-[2.5px] ring-[#05090c] ${
                pcOnline ? 'bg-j-green' : 'bg-white/30'
              }`}
            />
          </div>

          <div className="ml-2.5 min-w-0 flex-1">
            <h1 className="truncate text-[16px] font-semibold leading-tight text-white">{charName}</h1>
            <p
              className={`truncate text-[12px] leading-tight ${
                !pcOnline
                  ? 'text-white/45'
                  : askingReason
                    ? 'text-j-amber'
                    : busy
                      ? 'text-j-cyan'
                      : 'text-j-green'
              }`}
            >
              {statusText}
            </p>
          </div>

          <button
            type="button"
            onClick={onNewChat}
            className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-3 text-[12px] font-medium text-white/80 active:bg-white/[0.12]"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            New
          </button>

          <button
            type="button"
            onClick={onStartCall}
            disabled={!pcOnline}
            aria-label={`Call ${charName}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors active:bg-white/[0.08] disabled:opacity-35"
          >
            <PhoneIcon className="h-5 w-5" strokeWidth={1.9} />
          </button>
        </div>

        {historyItems.length > 0 && (
          <div className="no-scrollbar mx-auto flex max-w-[40rem] gap-1.5 overflow-x-auto border-t border-white/[0.04] px-3 py-2">
            {historyItems.slice(0, 10).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onLoadHistory(h.id)}
                className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-[11.5px] font-medium text-white/70 active:bg-white/[0.1]"
              >
                {h.title}
              </button>
            ))}
          </div>
        )}
      </header>

      <div
        ref={listRef}
        onScroll={onScroll}
        className="custom-scrollbar relative flex-1 overflow-y-auto overscroll-contain px-4 py-4"
      >
        <div className="mx-auto flex max-w-[40rem] flex-col gap-3 pb-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center py-14 text-center">
              <p className="text-[15px] font-medium text-white/70">Message {charName}</p>
              <p className="mt-1.5 max-w-[260px] text-[12.5px] leading-relaxed text-white/40">
                {pcOnline
                  ? `Your messages go to ${charName} on your PC. Replies show up here.`
                  : 'Runs straight on your PC with full access to your files, memory, and photos up to 50 MB.'}
              </p>
            </div>
          )}

          {messages.map((m) => {
            const timeLabel = formatMsgTime(m.ts);
            return (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-[20px] px-4 py-2.5 text-[15px] leading-[1.5] ${
                    m.role === 'user'
                      ? 'rounded-br-[6px] bg-j-cyan/[0.16] text-white ring-1 ring-inset ring-j-cyan/30'
                      : 'rounded-bl-[6px] bg-white/[0.05] text-white/90 ring-1 ring-inset ring-white/[0.07]'
                  }`}
                >
                  {m.attachmentNames && m.attachmentNames.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1.5">
                      {m.attachmentNames.map((n, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-lg bg-black/35 px-2 py-0.5 text-[11.5px] text-j-cyan"
                        >
                          <PaperclipIcon size={11} />
                          {n}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.role === 'assistant' ? (
                    <MarkdownText text={m.text} streaming={m.streaming} />
                  ) : (
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  )}
                </div>

                {(m.spoken || timeLabel || (m.role === 'assistant' && !m.streaming && m.text)) && (
                  <div
                    className={`mt-1 flex items-center gap-2 text-[11.5px] text-white/35 ${
                      m.role === 'user' ? 'mr-1' : 'ml-1'
                    }`}
                  >
                    {m.spoken && (
                      <span className="inline-flex items-center gap-0.5" title="Spoken">
                        <MicIcon className="h-3 w-3" strokeWidth={2.2} />
                        <span>Spoken</span>
                      </span>
                    )}
                    {timeLabel && <span>{timeLabel}</span>}
                    {m.role === 'assistant' && !m.streaming && m.text && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(m.text).catch(() => {});
                          setCopiedId(m.id);
                          window.setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 1500);
                        }}
                        aria-label="Copy message"
                        className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-white/40 transition-colors hover:text-white/80"
                      >
                        {copiedId === m.id ? (
                          <>
                            <CheckIcon size={11} className="text-j-green" />
                            <span className="text-j-green">Copied</span>
                          </>
                        ) : (
                          <CopyIcon size={11} />
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {showScrollBtn && (
          <button
            type="button"
            onClick={() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })}
            className="bottom-chat-pill fixed left-1/2 z-20 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#0f1a20]/95 px-3.5 text-[12.5px] font-medium text-white/80 ring-1 ring-white/10 backdrop-blur"
          >
            <ArrowDownIcon className="h-3.5 w-3.5" />
            New messages
          </button>
        )}
      </div>

      {menuOpen && <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <footer className="relative z-20 shrink-0 border-t border-white/[0.06] bg-[#05090c]/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl">
        <div className="mx-auto max-w-[40rem]">
          {pendingAttachments.length > 0 && (
            <div className="no-scrollbar -mx-3 mb-2 flex gap-3 overflow-x-auto px-3 pb-0.5 pt-2">
              {pendingAttachments.map((att) => {
                const uploading = att.state === 'preparing' || att.state === 'uploading';
                const failed = att.state === 'failed';
                const pct = Math.round(att.progress);
                const r = 14;
                const circ = 2 * Math.PI * r;
                return (
                  <div key={att.id} className="relative shrink-0">
                    {att.kind === 'image' && att.preview ? (
                      <span
                        className={`relative block h-16 w-16 overflow-hidden rounded-[14px] bg-white/[0.05] ring-1 ring-inset ${
                          failed ? 'ring-red-400/50' : 'ring-white/[0.1]'
                        }`}
                      >
                        <img src={att.preview} alt={att.name} className={`h-full w-full object-cover ${failed ? 'opacity-45' : ''}`} />
                        {uploading && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                            <svg viewBox="0 0 36 36" width={36} height={36} className="-rotate-90">
                              <circle cx="18" cy="18" r={r} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="3" />
                              <circle
                                cx="18"
                                cy="18"
                                r={r}
                                fill="none"
                                stroke="#00e5ff"
                                strokeWidth="3"
                                strokeLinecap="round"
                                strokeDasharray={circ}
                                strokeDashoffset={circ * (1 - Math.max(0.05, pct / 100))}
                              />
                            </svg>
                          </span>
                        )}
                        {failed && onRetryAttachment && (
                          <button
                            type="button"
                            onClick={() => onRetryAttachment(att.id)}
                            aria-label={`Try ${att.name} again`}
                            className="absolute inset-0 flex items-center justify-center bg-black/60 text-white"
                          >
                            <RefreshCwIcon className="h-4 w-4" />
                          </button>
                        )}
                      </span>
                    ) : (
                      <span
                        className={`flex h-16 w-[210px] items-center gap-2.5 rounded-[14px] bg-white/[0.06] pl-2.5 pr-3 ring-1 ring-inset ${
                          failed ? 'ring-red-400/50' : 'ring-white/[0.09]'
                        }`}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-j-cyan/15 text-j-cyan">
                          <FileTextIcon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-white/90">{att.name}</span>
                          {failed ? (
                            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-red-400">
                              <span className="truncate">{att.error || 'Failed'}</span>
                              {onRetryAttachment && (
                                <button
                                  type="button"
                                  onClick={() => onRetryAttachment(att.id)}
                                  className="shrink-0 font-semibold text-white underline"
                                >
                                  Try again
                                </button>
                              )}
                            </span>
                          ) : (
                            <span className="mt-0.5 block truncate text-[11.5px] text-white/45">
                              {uploading ? `Sending ${pct}%` : `${Math.max(1, Math.round(att.file.size / 1024))} KB`}
                            </span>
                          )}
                        </span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(att.id)}
                      aria-label={`Remove ${att.name}`}
                      className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#1c272d] text-white/85 ring-1 ring-white/15 active:scale-90"
                    >
                      <XIcon className="h-3.5 w-3.5" strokeWidth={2.5} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="relative flex items-end gap-2">
            {menuOpen && (
              <div
                role="menu"
                className="absolute bottom-full left-0 z-30 mb-2 w-[264px] origin-bottom-left overflow-hidden rounded-[20px] bg-[#0d171c]/95 p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.09] backdrop-blur-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    photoInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-left transition-colors active:bg-white/[0.07]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-j-cyan/15 text-j-cyan">
                    <ImageIcon className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-medium leading-tight text-white">Photos</span>
                    <span className="mt-0.5 block text-[12px] leading-tight text-white/45">From your gallery</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    cameraInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-left transition-colors active:bg-white/[0.07]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-emerald-400/15 text-emerald-300">
                    <CameraIcon className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-medium leading-tight text-white">Camera</span>
                    <span className="mt-0.5 block text-[12px] leading-tight text-white/45">Take a photo right now</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    docInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-left transition-colors active:bg-white/[0.07]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-purple-400/15 text-purple-300">
                    <FileTextIcon className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-medium leading-tight text-white">Document</span>
                    <span className="mt-0.5 block text-[12px] leading-tight text-white/45">PDF, Word, Excel and more</span>
                  </span>
                </button>

                <p className="px-3 pb-1.5 pt-1 text-[11px] leading-snug text-white/35">
                  50 MB each · straight to your PC
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Attach"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/80 transition-colors active:bg-white/[0.12]"
            >
              <PaperclipIcon className="h-5 w-5" strokeWidth={1.9} />
            </button>

            <div className="flex min-h-[44px] flex-1 items-center rounded-[22px] border border-white/[0.1] bg-white/[0.05] px-4 py-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                placeholder={`Message ${charName}…`}
                className="max-h-[132px] w-full resize-none bg-transparent text-[15px] leading-snug text-white placeholder:text-white/35 focus:outline-none"
              />
            </div>

            {streaming && !canSend && onStopGenerating ? (
              <button
                type="button"
                onClick={onStopGenerating}
                aria-label="Stop"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white active:scale-90"
              >
                <span className="h-3.5 w-3.5 rounded-[3px] bg-white" />
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!canSend}
                aria-label="Send"
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                  canSend
                    ? 'bg-[linear-gradient(180deg,#f4fdff_0%,#cdeef7_100%)] text-[#06141a] shadow-[0_0_18px_rgba(0,229,255,0.18)] active:scale-90'
                    : 'bg-white/[0.06] text-white/30'
                }`}
              >
                <ArrowUpIcon className="h-[19px] w-[19px]" strokeWidth={2.6} />
              </button>
            )}
          </div>

          {draft.length > MAX_CHARS - 200 && (
            <p className={`mt-1.5 pr-3 text-right text-[11.5px] ${draft.length > MAX_CHARS ? 'text-[#ff9b9b]' : 'text-white/40'}`}>
              {draft.length} / {MAX_CHARS}
            </p>
          )}
        </div>
      </footer>

      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) onAddAttachments(e.target.files, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          if (e.target.files) onAddAttachments(e.target.files, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) onAddAttachments(e.target.files, 'document');
          e.target.value = '';
        }}
      />
    </div>
  );
};
