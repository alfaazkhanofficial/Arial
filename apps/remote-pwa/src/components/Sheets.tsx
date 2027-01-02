import React, { useEffect } from 'react';
import { BeforeInstallPromptEvent, CharacterItem, ConfirmRequest, Page, UndoState } from '../types';
import type { PairedPcRecord } from '../lib/crypto';
import { PushSettingsSection } from './PushSettingsSection';
import { BellIcon } from './NotificationIcons';
import { canUseCallPip } from '../lib/callPip';
import {
  BrainIcon,
  CheckIcon,
  DashboardIcon,
  DownloadIcon,
  FileTextIcon,
  HelpCircleIcon,
  ListTodoIcon,
  LogOutIcon,
  MonitorIcon,
  PhoneIcon,
  RefreshCwIcon,
  SettingsIcon,
  Undo2Icon,
  XIcon,
  ZapIcon,
} from './Icons';

interface SidebarProps {
  open: boolean;
  page: Page;
  pcName: string;
  pcOnline: boolean;
  unreadNotifications?: number;
  installPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  onClose: () => void;
  onNavigate: (p: Page) => void;
  onOpenSettings: () => void;
  onOpenHowCallsWork: () => void;
  onInstallApp: () => void;
}

const NAV_ITEMS: Array<{ id: Page; label: string; Icon: React.FC<{ size?: number; className?: string }> }> = [
  { id: 'home', label: 'Dashboard', Icon: DashboardIcon },
  { id: 'tasks', label: 'To-do List', Icon: ListTodoIcon },
  { id: 'notes', label: 'Notes', Icon: FileTextIcon },
  { id: 'routines', label: 'Routines', Icon: ZapIcon },
  { id: 'notifications', label: 'Notifications', Icon: ({ size = 17, className = '' }) => <BellIcon size={size} className={className} /> },
];

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  page,
  pcName,
  pcOnline,
  unreadNotifications = 0,
  installPrompt,
  isInstalled,
  onClose,
  onNavigate,
  onOpenSettings,
  onOpenHowCallsWork,
  onInstallApp,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        aria-hidden={open ? 'false' : 'true'}
        style={{ transform: open ? 'translateX(0)' : 'translateX(-100%)' }}
        className={`fixed inset-y-0 left-0 z-50 flex w-full max-w-[300px] flex-col border-r border-white/10 bg-j-void/95 pt-safe pb-safe shadow-[20px_0_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition-transform duration-300 ease-out ${
          open ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/5 px-6 py-5">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="" className="h-5 w-5 rounded object-contain" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.28em] text-j-cyan">
              ARIAL Remote
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 rounded-full p-2 text-j-text-secondary transition-colors hover:bg-white/5 hover:text-white"
          >
            <XIcon size={20} />
          </button>
        </div>

        <nav className="no-scrollbar flex-1 overflow-y-auto p-3">
          <ul className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = page === id || (id === 'notes' && page === 'note-editor');
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(id);
                      onClose();
                    }}
                    className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[14px] font-medium transition-colors ${
                      active ? 'bg-white/[0.06] text-white' : 'text-white/60 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-full bg-j-cyan"
                      />
                    )}
                    <Icon size={17} className={active ? 'text-j-cyan' : 'text-white/45'} />
                    <span className="flex-1 truncate">{label}</span>
                    {id === 'notifications' && unreadNotifications > 0 && (
                      <span className="np-badge-count">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenHowCallsWork();
            }}
            className="mt-3 flex w-full items-center gap-3 rounded-lg border-t border-white/5 px-3 pb-3 pt-4 text-left text-[14px] font-medium text-white/60 transition-colors hover:text-white active:bg-white/[0.04]"
          >
            <HelpCircleIcon size={17} className="text-white/45" />
            How calls work
          </button>

          {installPrompt && !isInstalled && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onInstallApp();
              }}
              className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[14px] font-medium text-j-cyan transition-colors hover:bg-j-cyan/10"
            >
              <DownloadIcon size={17} className="text-j-cyan" />
              Install App
            </button>
          )}
        </nav>

        <div className="shrink-0 border-t border-white/5 p-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/5"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  pcOnline ? 'bg-j-green' : 'bg-white/30'
                }`}
              />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-white">{pcName || 'Windows PC'}</div>
                <div className="truncate text-[11px] text-white/45">{pcOnline ? 'Online' : 'Offline'}</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              aria-label="Settings"
              title="Settings"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white/50 transition-colors hover:bg-white/5 hover:text-white"
            >
              <SettingsIcon size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

interface MemorySheetProps {
  open: boolean;
  charName: string;
  canCall: boolean;
  onCall: () => void;
  onClose: () => void;
}

const MEMORY_EXAMPLES = [
  '"What do you remember about me?"',
  '"Remember that my exam is on Friday."',
];

export const MemorySheet: React.FC<MemorySheetProps> = ({ open, charName, canCall, onCall, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center">
      <div onClick={onClose} className="absolute inset-0 bg-black/60" />
      <section
        className="sheet-panel relative w-full max-w-lg pb-safe"
        role="dialog"
        aria-modal="true"
        aria-labelledby="memory-title"
      >
        <div aria-hidden="true" className="sheet-grip" />
        <div className="px-6 pb-6 pt-6">
          <div className="flex items-start justify-between">
            <BrainIcon aria-hidden="true" className="h-6 w-6 text-j-cyan" strokeWidth={1.6} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 -mt-2 rounded-full p-2 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
            >
              <XIcon size={20} />
            </button>
          </div>
          <h2 id="memory-title" className="mt-4 text-[20px] font-semibold tracking-[-0.01em] text-white">
            Memory
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-white/60">
            What {charName} remembers about you is saved on your PC. Just talk about it on a call:
          </p>
          <ul className="mt-5 space-y-2.5 border-l border-white/10 pl-4 text-[15px] leading-snug text-white/85">
            {MEMORY_EXAMPLES.map((ex) => (
              <li key={ex}>{ex}</li>
            ))}
          </ul>
          {canCall ? (
            <button
              type="button"
              onClick={onCall}
              className="btn-ice mt-7 h-[54px] w-full text-[16px]"
            >
              <PhoneIcon className="h-[18px] w-[18px]" strokeWidth={2.3} />
              {charName.length <= 16 ? `Call ${charName}` : 'Call'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="btn-ice mt-7 h-[54px] w-full text-[16px]"
            >
              Done
            </button>
          )}
        </div>
      </section>
    </div>
  );
};

interface SettingsDialogProps {
  open: boolean;
  section: 'all' | 'character';
  pcName: string;
  pcOnline: boolean;
  paired: boolean;
  pairedPc: PairedPcRecord | null;
  characters: CharacterItem[];
  activeCharId: string;
  look: 'waves' | 'bob' | 'silk';
  avatarOn: boolean;
  notifStatus: string;
  swUpdateReady?: boolean;
  onSelectChar: (id: string) => void;
  onSetLook: (look: 'waves' | 'bob' | 'silk') => void;
  onToggleAvatar: () => void;
  onRequestNotifications: () => void;
  onOpenNotifications?: () => void;
  onSubscriptionChanged?: () => void;
  onReplayWelcome?: () => void;
  onApplySwUpdate?: () => void;
  onCheckSwUpdate?: () => void;
  onUnpair: () => void;
  onClose: () => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  open,
  section,
  pcName,
  pcOnline,
  paired,
  pairedPc,
  characters,
  activeCharId,
  look,
  avatarOn,
  notifStatus: _notifStatus,
  swUpdateReady = false,
  onSelectChar,
  onSetLook,
  onToggleAvatar,
  onRequestNotifications: _onRequestNotifications,
  onOpenNotifications,
  onSubscriptionChanged,
  onReplayWelcome,
  onApplySwUpdate,
  onCheckSwUpdate,
  onUnpair,
  onClose,
}) => {
  const isMale = (c: CharacterItem) => c.gender === 'male' || /^male_/i.test(c.id);
  const femaleList = characters.filter((c) => !isMale(c));
  const maleList = characters.filter((c) => isMale(c));
  const activeIsMale = characters.some((c) => c.id === activeCharId && isMale(c));
  const [charTab, setCharTab] = React.useState<'female' | 'male'>(activeIsMale ? 'male' : 'female');

  React.useEffect(() => {
    if (open) setCharTab(activeIsMale ? 'male' : 'female');
  }, [open, activeIsMale]);

  if (!open) return null;

  const shownChars = charTab === 'male' ? maleList : femaleList;

  const renderCharChips = (list: CharacterItem[]) =>
    list.length === 0 ? (
      <p className="text-[12.5px] text-white/40">None available</p>
    ) : (
      <div className="flex flex-wrap gap-2">
        {list.map((c) => {
          const active = c.id === activeCharId;
          return (
            <button
              key={c.id}
              type="button"
              disabled={active}
              onClick={() => onSelectChar(c.id)}
              aria-pressed={active}
              className={`flex h-10 max-w-full items-center gap-1.5 rounded-full border px-4 text-[13.5px] font-medium transition-colors ${
                active
                  ? 'border-white/20 bg-white/10 text-white'
                  : 'border-white/10 text-white/65 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              {active && <CheckIcon size={14} className="shrink-0 text-j-green" strokeWidth={2.5} />}
              <span className="truncate">{c.character || c.name || c.id}</span>
            </button>
          );
        })}
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div onClick={onClose} className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative mx-3 mb-3 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141414] shadow-2xl pb-safe"
        role="dialog"
        aria-label={section === 'character' ? 'Character' : 'Settings'}
      >
        <div className="flex items-start justify-between border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold text-white">
              {section === 'character' ? 'Character' : 'Settings'}
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12.5px] text-white/50">
              <MonitorIcon size={13} className="shrink-0" />
              {pcName ? `ARIAL on ${pcName}` : 'ARIAL on your PC'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 rounded-full p-2 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
          >
            <XIcon size={20} />
          </button>
        </div>

        <div className="custom-scrollbar flex flex-1 flex-col gap-6 overflow-y-auto px-5 py-5">
          {pcOnline ? (
            <>
              <p className="text-[12.5px] leading-relaxed text-white/55">
                These are your PC&apos;s settings — changes apply to ARIAL on your PC right away.
              </p>

              <section>
                {section === 'all' && <h3 className="mb-3 text-[13px] font-semibold text-white">Character</h3>}
                <div className="mb-3 flex gap-1.5 rounded-xl border border-white/10 bg-black/30 p-1">
                  {(['female', 'male'] as const).map((tab) => {
                    const active = charTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setCharTab(tab)}
                        className={`flex-1 rounded-lg py-1.5 text-[12.5px] font-medium capitalize transition-colors ${
                          active ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white/80'
                        }`}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
                {renderCharChips(shownChars)}
              </section>

              <section>
                <h3 className="mb-3 text-[13px] font-semibold text-white">Hologram Look</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onToggleAvatar}
                    className={`h-10 rounded-full border px-4 text-[13px] font-medium transition-colors ${
                      avatarOn ? 'border-j-cyan/40 bg-j-cyan/15 text-j-cyan' : 'border-white/10 text-white/60'
                    }`}
                  >
                    Avatar: {avatarOn ? 'On' : 'Orb only'}
                  </button>
                  {(['waves', 'bob', 'silk'] as const).map((lk) => (
                    <button
                      key={lk}
                      type="button"
                      onClick={() => onSetLook(lk)}
                      className={`h-10 rounded-full border px-4 text-[13px] font-medium capitalize transition-colors ${
                        look === lk ? 'border-white/25 bg-white/15 text-white' : 'border-white/10 text-white/60'
                      }`}
                    >
                      {lk}
                    </button>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <div className="flex flex-col items-center py-6 text-center">
              <MonitorIcon size={36} strokeWidth={1.3} className="text-white/35" />
              <p className="mt-4 text-[15px] font-semibold text-white">Your PC is offline</p>
              <p className="mt-2 max-w-[18rem] text-[13px] leading-relaxed text-white/55">
                Open ARIAL on your PC. Its character and voice settings show up here as soon as it is online.
              </p>
            </div>
          )}

          {section === 'all' && (
            <section className="space-y-3 border-t border-white/10 pt-5">
              <h3 className="text-[13px] font-semibold text-white">Phone & Notifications</h3>
              <PushSettingsSection
                pairedPc={pairedPc}
                open={open}
                onSubscriptionChanged={onSubscriptionChanged}
              />
              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenNotifications();
                  }}
                  className="flex h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[13.5px] font-medium text-white/85"
                >
                  <span>Notification history</span>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-j-cyan">Open</span>
                </button>
              )}
              {onReplayWelcome && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReplayWelcome();
                  }}
                  className="flex h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[13.5px] font-medium text-white/85"
                >
                  <span>Welcome walkthrough</span>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-white/50">Replay</span>
                </button>
              )}
              {(onApplySwUpdate || onCheckSwUpdate) && (
                <button
                  type="button"
                  onClick={() => {
                    if (swUpdateReady && onApplySwUpdate) onApplySwUpdate();
                    else if (onCheckSwUpdate) onCheckSwUpdate();
                  }}
                  className="flex h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[13.5px] font-medium text-white/85"
                >
                  <span className="flex items-center gap-2">
                    <RefreshCwIcon size={14} className={swUpdateReady ? 'text-j-cyan' : 'text-white/45'} />
                    {swUpdateReady ? 'App update ready' : 'Check for app update'}
                  </span>
                  <span className={`font-mono text-[11px] uppercase tracking-wider ${swUpdateReady ? 'text-j-cyan' : 'text-white/50'}`}>
                    {swUpdateReady ? 'Update' : 'Check'}
                  </span>
                </button>
              )}
              {paired && (
                <button
                  type="button"
                  onClick={onUnpair}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 text-[13.5px] font-medium text-red-400"
                >
                  <LogOutIcon size={15} />
                  Unpair this phone
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export const HowCallsWorkSheet: React.FC<{ open: boolean; charName: string; onClose: () => void }> = ({
  open,
  charName,
  onClose,
}) => {
  if (!open) return null;
  const canMinimize = canUseCallPip();
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center">
      <div onClick={onClose} className="absolute inset-0 bg-black/60" />
      <section className="sheet-panel relative w-full max-w-lg px-6 pb-6 pt-4 pb-safe">
        <div className="sheet-grip" />
        <h2 className="mt-5 text-[19px] font-semibold text-white">How calls work</h2>
        <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-white/65">
          <p>Voice calls stream directly between your phone and ARIAL on your PC over encrypted WebRTC &amp; relay audio.</p>
          <p>
            Keep the call screen open while talking
            {canMinimize ? (
              <>
                , tap <strong className="text-white">Minimize</strong> to keep a floating call window while using other apps
              </>
            ) : null}
            , or tap <strong className="text-white">Lock</strong> before putting your phone in your pocket.
          </p>
          <p>Tap the Camera button during a call to show {charName} anything around you (GPS &amp; EXIF metadata are stripped automatically).</p>
        </div>
        <button type="button" onClick={onClose} className="btn-ice mt-6 h-[50px] w-full text-[15px]">
          Got it
        </button>
      </section>
    </div>
  );
};

const UPD_R = 33;
const UPD_C = 2 * Math.PI * UPD_R;

export const UpdateModal: React.FC<{
  open: boolean;
  updating: boolean;
  onUpdate: () => void;
  onLater: () => void;
}> = ({ open, updating, onUpdate, onLater }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center px-3 pb-3 sm:items-center">
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/60 to-black/40" />
      <div className="relative w-full max-w-[26rem] pb-safe">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-title"
          aria-busy={updating}
          className={`rounded-[28px] border border-white/[0.1] bg-[#0b1217] px-6 pt-8 text-center transition-[padding] duration-500 ${
            updating ? 'pb-8' : 'pb-4'
          } shadow-[0_24px_60px_rgba(0,0,0,0.6)]`}
        >
          <div className="relative mx-auto flex h-[72px] w-[72px] items-center justify-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 72 72"
              className={`absolute inset-0 h-full w-full ${updating ? 'animate-spin' : ''}`}
              style={updating ? { animationDuration: '1.4s' } : undefined}
            >
              <circle cx="36" cy="36" r={UPD_R} fill="none" stroke="white" strokeOpacity="0.12" strokeWidth="1.5" />
              <circle
                cx="36"
                cy="36"
                r={UPD_R}
                fill="none"
                stroke="rgb(var(--j-cyan-rgb))"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeDasharray={`${UPD_C * 0.26} ${UPD_C}`}
                className={`transition-opacity duration-500 ${updating ? 'opacity-100' : 'opacity-0'}`}
              />
            </svg>
            <img src="/icon-192.png" alt="" className="h-10 w-10 rounded-[10px] object-contain" />
          </div>

          <h2 id="update-title" className="mt-5 text-[20px] font-semibold tracking-[-0.01em] text-white">
            {updating ? 'Updating…' : 'A new version is ready'}
          </h2>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-white/55">
            {updating ? 'The app will reopen in a moment.' : 'It takes a few seconds.'}
          </p>

          {!updating && (
            <div>
              <button type="button" onClick={onUpdate} className="btn-ice mt-7 h-[54px] w-full text-[16px]">
                Update Now
              </button>
              <button
                type="button"
                onClick={onLater}
                className="mt-1 h-12 w-full rounded-full text-[14.5px] font-medium text-white/50 transition-colors active:text-white"
              >
                Later
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const ReachPromptBanner: React.FC<{
  open: boolean;
  charName: string;
  busy: boolean;
  error?: string | null;
  onEnable: () => void;
  onDismiss: () => void;
}> = ({ open, charName, busy, error, onEnable, onDismiss }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[55] mx-auto max-w-md rounded-2xl border border-white/10 bg-[#141414]/95 p-4 shadow-2xl backdrop-blur-md"
      role="region"
      aria-label="Notifications"
    >
      <div className="flex items-start gap-3">
        <BellIcon size={18} className="mt-0.5 shrink-0 text-j-cyan" />
        <p className="text-[13.5px] leading-relaxed text-white/85">
          Turn on notifications so {charName} can reach you for reminders and approvals.
        </p>
      </div>
      {error && <p className="mt-2 pl-[30px] text-[12px] leading-relaxed text-amber-300/90">{error}</p>}
      <div className="mt-3.5 flex gap-2 pl-[30px]">
        <button
          type="button"
          onClick={onEnable}
          disabled={busy}
          className="h-9 rounded-full bg-white px-5 text-[13px] font-semibold text-black transition-transform active:scale-[0.97] disabled:opacity-60"
        >
          {busy ? 'Turning on…' : 'Turn on'}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={busy}
          className="h-9 rounded-full px-4 text-[13px] font-medium text-white/55 transition-colors active:text-white"
        >
          Not now
        </button>
      </div>
    </div>
  );
};

export const ReachIncomingSheet: React.FC<{
  data: { title: string; body: string; at: number } | null;
  charName: string;
  pcOnline: boolean;
  onCall: () => void;
  onOpenNotifications: () => void;
  onDismiss: () => void;
}> = ({ data, charName, pcOnline, onCall, onOpenNotifications, onDismiss }) => {
  if (!data) return null;
  return (
    <div className="fixed inset-0 z-[72] flex items-end justify-center bg-black/75 px-4 pb-6 backdrop-blur-sm sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-[28px] border border-white/[0.1] bg-[#0b1217] p-6 text-center shadow-[0_24px_60px_rgba(0,0,0,0.65)] pb-safe"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-j-cyan/15 text-j-cyan">
          <BellIcon size={22} />
        </div>
        <h2 className="mt-4 text-[19px] font-semibold text-white">{data.title || charName}</h2>
        {data.body && <p className="mt-2 text-[14.5px] leading-relaxed text-white/75">{data.body}</p>}
        <p className="mt-2 font-mono text-[11px] text-white/40">
          {new Date(data.at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </p>

        <div className="mt-6 flex flex-col gap-2">
          {pcOnline && (
            <button type="button" onClick={onCall} className="btn-ice h-[52px] w-full text-[15.5px]">
              <PhoneIcon size={17} strokeWidth={2.3} />
              Call {charName}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNotifications}
            className="flex h-11 w-full items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-medium text-white/85"
          >
            Open notifications
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="h-10 w-full rounded-full text-[13.5px] font-medium text-white/50 hover:text-white"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
};

export const ConfirmActionModal: React.FC<{
  req: ConfirmRequest | null;
  onRespond: (approved: boolean) => void;
}> = ({ req, onRespond }) => {
  if (!req) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 px-5 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-j-amber/35 bg-[#0b1217] p-5 shadow-2xl">
        <p className="micro-label text-j-amber">{req.risk} action</p>
        <p className="mt-2 text-[15px] leading-relaxed text-white/90">
          {req.action}: <strong className="text-white">{req.target}</strong>
        </p>
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={() => onRespond(false)}
            className="flex h-11 flex-1 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-semibold text-white/80"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={() => onRespond(true)}
            className="btn-ice h-11 flex-1 text-[14px]"
          >
            Allow
          </button>
        </div>
      </div>
    </div>
  );
};

export const UndoToast: React.FC<{
  undo: UndoState | null;
  onRun: () => void;
  onDismiss: () => void;
}> = ({ undo, onRun, onDismiss }) => {
  if (!undo) return null;
  const dur = Math.max(500, undo.until - Date.now());
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="pointer-events-auto relative flex w-full max-w-sm items-center gap-3 overflow-hidden rounded-xl border border-white/10 bg-[#101a1e]/95 px-4 py-3 shadow-[0_8px_32px_rgba(0,0,0,0.55)] backdrop-blur-xl">
        <span className="flex-1 text-[13px] font-medium text-white/90">{undo.message}</span>
        <button
          type="button"
          onClick={onRun}
          className="flex items-center gap-1.5 rounded-lg bg-j-cyan/15 px-3 py-1.5 text-[12px] font-bold uppercase tracking-wider text-j-cyan transition-colors hover:bg-j-cyan/25"
        >
          <Undo2Icon size={13} />
          Undo
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="text-[11px] font-medium text-white/30 hover:text-white/70"
        >
          Dismiss
        </button>
        <span
          className="absolute inset-x-0 bottom-0 h-[2px] bg-j-cyan/60"
          style={{ animation: `shrink-x ${dur}ms linear forwards`, transformOrigin: 'left' }}
        />
      </div>
    </div>
  );
};
