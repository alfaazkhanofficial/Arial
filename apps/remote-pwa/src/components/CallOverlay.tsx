import React, { useCallback, useEffect, useRef, useState } from 'react';
import { OrbState, ParticleOrb } from './ParticleOrb';
import { AudioRoute } from '../types';
import {
  BluetoothIcon,
  CameraIcon,
  CheckIcon,
  ImageIcon,
  Loader2Icon,
  LockIcon,
  MicIcon,
  MicOffIcon,
  PhoneOffIcon,
  PictureInPictureIcon,
  RefreshCwIcon,
  SmartphoneIcon,
  SwitchCameraIcon,
  Volume2Icon,
  XIcon,
} from './Icons';

interface CallOverlayProps {
  open: boolean;
  charName: string;
  pcOnline: boolean;
  callState: OrbState;
  muted: boolean;
  audioRoute: AudioRoute;
  audioLevel: number;
  caption: string;
  callSeconds: number;
  hologramSrc: string;
  avatarEnabled: boolean;
  canMinimize?: boolean;
  pipActive?: boolean;
  askingReason?: string | null;
  onMinimizePip?: () => void;
  onToggleMute: () => void;
  onSelectAudioRoute: (route: AudioRoute) => void;
  onEndCall: () => void;
  onCallAgain: () => void;
  onSendPhoto: (file: File, caption: string) => Promise<void>;
}

const GUARD_KEY = '__arialCallGuard';
const UNLOCK_HOLD_MS = 1400;
const COACH_STORAGE_KEY = 'arial-call-coach:v1';

export const CallOverlay: React.FC<CallOverlayProps> = ({
  open,
  charName,
  pcOnline,
  callState,
  muted,
  audioRoute,
  audioLevel,
  caption,
  callSeconds,
  hologramSrc,
  avatarEnabled,
  canMinimize = false,
  pipActive = false,
  askingReason = null,
  onMinimizePip,
  onToggleMute,
  onSelectAudioRoute,
  onEndCall,
  onCallAgain,
  onSendPhoto,
}) => {
  const [locked, setLocked] = useState(false);
  const [routeSheetOpen, setRouteSheetOpen] = useState(false);
  const [leaveSheetOpen, setLeaveSheetOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showCoach, setShowCoach] = useState(false);
  const [awayWarn, setAwayWarn] = useState(false);
  const [unlockProgress, setUnlockProgress] = useState(false);
  const [vh, setVh] = useState(() => (typeof window === 'undefined' ? 844 : window.innerHeight));

  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const unlockTimerRef = useRef<number | null>(null);

  const fmtDuration = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const mm = h ? String(m).padStart(2, '0') : String(m);
    const ss = String(sec).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  };

  // Back-button guard (__arialCallGuard, mirroring __stonicCallGuard)
  useEffect(() => {
    if (!open) return;
    const isGuarded = () => {
      const st = window.history.state as Record<string, unknown> | null;
      return Boolean(st && typeof st === 'object' && st[GUARD_KEY] === true);
    };
    const pushGuard = () => {
      if (isGuarded()) return;
      try {
        const cur = typeof window.history.state === 'object' && window.history.state !== null ? window.history.state : {};
        window.history.pushState({ ...(cur as Record<string, unknown>), [GUARD_KEY]: true }, '');
      } catch {}
    };
    const onPop = () => {
      if (!isGuarded()) setLeaveSheetOpen(true);
    };
    pushGuard();
    window.addEventListener('popstate', onPop);
    const events = ['pointerup', 'click', 'keydown'] as const;
    for (const ev of events) window.addEventListener(ev, pushGuard, true);

    return () => {
      window.removeEventListener('popstate', onPop);
      for (const ev of events) window.removeEventListener(ev, pushGuard, true);
      window.setTimeout(() => {
        if (isGuarded()) {
          try { window.history.back(); } catch {}
        }
      }, 0);
    };
  }, [open]);

  // First 3 calls coach banner
  useEffect(() => {
    if (!open) return;
    setLocked(false);
    setRouteSheetOpen(false);
    setLeaveSheetOpen(false);
    setCameraOpen(false);
    setAwayWarn(false);
    try {
      const seen = Number(window.localStorage.getItem(COACH_STORAGE_KEY) || '0');
      if (seen < 3) {
        window.localStorage.setItem(COACH_STORAGE_KEY, String(seen + 1));
        setShowCoach(true);
      } else {
        setShowCoach(false);
      }
    } catch {
      setShowCoach(false);
    }
  }, [open]);

  // Wake Lock when locked/in call & away detection
  useEffect(() => {
    if (!open) {
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
      return;
    }
    const acquire = async () => {
      try {
        const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
        if (nav.wakeLock) wakeLockRef.current = await nav.wakeLock.request('screen');
      } catch {}
    };
    acquire();
    let hiddenAt: number | null = null;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else {
        acquire();
        if (hiddenAt !== null && Date.now() - hiddenAt > 4000) setAwayWarn(true);
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [open]);

  const clearUnlock = useCallback(() => {
    if (unlockTimerRef.current !== null) {
      window.clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
    setUnlockProgress(false);
  }, []);

  const beginUnlockHold = () => {
    clearUnlock();
    setUnlockProgress(true);
    unlockTimerRef.current = window.setTimeout(() => {
      unlockTimerRef.current = null;
      try { navigator.vibrate?.(12); } catch {}
      setLocked(false);
      setUnlockProgress(false);
    }, UNLOCK_HOLD_MS);
  };

  if (!open) return null;

  const ended = callState === 'failed';
  const mode = callState === 'connecting' ? 'linking' : callState === 'thinking' ? 'thinking' : callState === 'speaking' ? 'speaking' : 'listening';
  const statusWord = askingReason
    ? `Waiting for your OK · ${askingReason}`
    : muted
      ? `You are muted. ${charName} cannot hear you.`
      : callState === 'connecting'
        ? 'Connecting…'
        : callState === 'thinking'
          ? 'Thinking…'
          : callState === 'speaking'
            ? 'Speaking'
            : 'Listening';

  const circleR = 40;
  const circleC = 2 * Math.PI * circleR;
  const headset = audioRoute === 'Bluetooth earbuds';
  const compact = vh < 720;
  const orbSize = Math.round(Math.min(220, Math.max(120, vh * 0.25)));
  const ringBoxSize = orbSize + 22;

  const RouteIcon = audioRoute === 'Bluetooth earbuds' ? BluetoothIcon : audioRoute === 'Speaker' ? Volume2Icon : SmartphoneIcon;

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#02060a] pt-safe pb-safe">
      {/* Ambient radial glow matching Stonic R2 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-[background] duration-700"
        style={{
          background:
            mode === 'linking'
              ? 'radial-gradient(circle at 50% 38%, rgb(255 199 0 / 0.10) 0%, transparent 60%)'
              : mode === 'speaking'
                ? 'radial-gradient(circle at 50% 38%, rgb(0 229 255 / 0.17) 0%, transparent 60%)'
                : 'radial-gradient(circle at 50% 38%, rgb(0 229 255 / 0.10) 0%, transparent 60%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_50%,rgba(0,0,0,0.7)_100%)]"
      />

      {locked ? (
        <div
          className="absolute inset-0 z-20 flex select-none flex-col items-center justify-between bg-black px-6 pb-safe pt-safe"
          style={{ touchAction: 'none' }}
          onContextMenu={(e) => e.preventDefault()}
          role="dialog"
          aria-label="Screen locked"
        >
          <p className="pt-10 font-mono text-[11px] uppercase tracking-[0.18em] text-white/30">Screen locked</p>
          <div className="text-center">
            <p className="text-[16px] font-medium text-white/45">{muted ? 'You are muted' : `${charName} is listening`}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-white/30">
              {headset ? 'Talk through your earbuds.' : 'Talk through your phone.'} Touches are ignored.
            </p>
          </div>
          <div className="flex flex-col items-center gap-3 pb-12">
            <div
              className="relative flex h-[96px] w-[96px] cursor-pointer items-center justify-center rounded-full"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                beginUnlockHold();
              }}
              onPointerUp={clearUnlock}
              onPointerCancel={clearUnlock}
              onLostPointerCapture={clearUnlock}
            >
              <svg aria-hidden="true" viewBox="0 0 96 96" className="absolute inset-0 h-full w-full -rotate-90">
                <circle cx="48" cy="48" r={circleR} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="2" />
                <circle
                  cx="48"
                  cy="48"
                  r={circleR}
                  fill="none"
                  stroke="rgb(var(--j-cyan-rgb))"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={circleC}
                  strokeDashoffset={unlockProgress ? 0 : circleC}
                  style={{ transition: `stroke-dashoffset ${unlockProgress ? UNLOCK_HOLD_MS : 150}ms linear` }}
                />
              </svg>
              <LockIcon className="h-6 w-6 text-white/60" strokeWidth={1.8} />
            </div>
            <p className="text-[12.5px] font-medium text-white/35">Hold to unlock</p>
          </div>
        </div>
      ) : (
        <>
          <header className={`relative z-10 flex shrink-0 items-center justify-between gap-2 px-4 ${compact ? 'h-11' : 'h-14'}`}>
            <div className="flex min-w-0 items-center gap-2">
              {canMinimize && !ended && onMinimizePip && (
                <button
                  type="button"
                  onClick={onMinimizePip}
                  aria-label="Minimize call"
                  title="Minimize to floating window"
                  className="flex h-10 items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-[12px] font-medium text-white/85 transition-colors active:bg-white/[0.12]"
                >
                  <PictureInPictureIcon className="h-4 w-4" strokeWidth={1.9} />
                  <span>Minimize</span>
                </button>
              )}
              {!ended && (
                <span className="inline-flex items-center gap-2 font-mono text-[12px] tracking-[0.14em] text-white/70">
                  <span className="h-2 w-2 rounded-full bg-j-green animate-pulse" />
                  {fmtDuration(callSeconds)}
                </span>
              )}
              {pipActive && (
                <span className="rounded-full bg-j-cyan/15 px-2.5 py-0.5 text-[11px] font-medium text-j-cyan">
                  Floating
                </span>
              )}
            </div>
            <div className="flex justify-end">
              {!ended && pcOnline && (
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  aria-label={`Camera. Show ${charName} a photo`}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-white/85 transition-colors active:bg-white/[0.12]"
                >
                  <CameraIcon className="h-5 w-5" strokeWidth={1.8} />
                </button>
              )}
            </div>
          </header>

          <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-6 py-1 text-center">
            <div className="relative flex shrink-0 items-center justify-center text-j-cyan" style={{ width: ringBoxSize, height: ringBoxSize }}>
              {mode === 'linking' && (
                <>
                  <span aria-hidden="true" className="hud-ripple" />
                  <span aria-hidden="true" className="hud-ripple" style={{ animationDelay: '1200ms' }} />
                </>
              )}
              <span aria-hidden="true" className="call-ring" data-mode={mode} />
              <ParticleOrb
                size={orbSize}
                audioLevel={audioLevel}
                state={callState}
                hologramSrc={pcOnline ? hologramSrc : ''}
                avatarEnabled={avatarEnabled}
              />
            </div>

            <h2
              className={`font-display text-[32px] font-semibold uppercase leading-none tracking-[0.14em] ${
                compact ? 'mt-3' : 'mt-6'
              } ${ended ? 'text-white/55' : 'text-white'}`}
            >
              {charName}
            </h2>

            <p
              aria-live="polite"
              className={`flex max-w-[21rem] items-center justify-center gap-2.5 text-[15px] leading-snug text-white/80 ${
                compact ? 'mt-2' : 'mt-3'
              }`}
            >
              {!ended &&
                (muted ? (
                  <MicOffIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-j-amber" strokeWidth={2} />
                ) : (
                  <span aria-hidden="true" className="eq text-j-cyan" data-mode={mode}>
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                ))}
              <span className="line-clamp-2">{statusWord}</span>
            </p>

            {!ended && (
              <div className={`flex items-start justify-center ${compact ? 'mt-1.5 min-h-[20px]' : 'mt-3 min-h-[42px]'}`}>
                {caption && (
                  <p className={`max-w-[19rem] text-[13px] italic leading-relaxed text-white/60 ${compact ? 'line-clamp-2' : 'line-clamp-3'}`}>
                    &ldquo;{caption}&rdquo;
                  </p>
                )}
              </div>
            )}
          </main>

          <footer className={`relative z-10 shrink-0 px-4 ${compact ? 'pb-3' : 'pb-6'}`}>
            {ended ? (
              <div className="mx-auto flex max-w-[22rem] flex-col items-center gap-1 pb-2">
                {pcOnline && (
                  <button type="button" onClick={onCallAgain} className="btn-ice h-[54px] w-full text-[15.5px]">
                    Call again
                  </button>
                )}
                <button
                  type="button"
                  onClick={onEndCall}
                  className="h-12 w-full rounded-full text-[14.5px] font-medium text-white/60 transition-colors active:text-white"
                >
                  Close
                </button>
              </div>
            ) : (
              <>
                {(awayWarn || showCoach) && (
                  <div
                    role="status"
                    className="mx-auto mb-3 flex max-w-[24rem] items-start gap-3 rounded-2xl border border-white/[0.08] bg-[#0d151b] py-3 pl-4 pr-2 text-left"
                  >
                    <LockIcon aria-hidden="true" className={`mt-[3px] h-4 w-4 shrink-0 ${awayWarn ? 'text-j-amber' : 'text-white/55'}`} strokeWidth={2} />
                    <p className="flex-1 text-[13px] leading-relaxed text-white/80">
                      {awayWarn
                        ? 'Your phone turned off the mic while you were away. Keep this screen open while you talk.'
                        : 'Keep this screen open while you talk. For your pocket, tap Lock.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setAwayWarn(false);
                        setShowCoach(false);
                      }}
                      aria-label="Got it"
                      className="-mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/45 transition-colors active:bg-white/[0.08] active:text-white"
                    >
                      <XIcon className="h-4 w-4" strokeWidth={2.2} />
                    </button>
                  </div>
                )}

                <div className="mx-auto flex max-w-[24rem] items-start justify-around rounded-[28px] border border-white/[0.07] bg-white/[0.04] px-2 py-3">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className="flex min-w-[68px] flex-col items-center gap-1.5 text-[12px] font-medium text-white/75"
                  >
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                        muted ? 'bg-j-amber/20 text-j-amber' : 'bg-white/[0.06] text-white'
                      }`}
                    >
                      {muted ? <MicOffIcon className="h-6 w-6" strokeWidth={1.8} /> : <MicIcon className="h-6 w-6" strokeWidth={1.8} />}
                    </span>
                    <span>{muted ? 'Unmute' : 'Mute'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRouteSheetOpen(true)}
                    className="flex min-w-[68px] flex-col items-center gap-1.5 text-[12px] font-medium text-white/75"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-white">
                      <RouteIcon className="h-6 w-6" strokeWidth={1.8} />
                    </span>
                    <span>{audioRoute === 'Bluetooth earbuds' ? 'Bluetooth' : audioRoute}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLocked(true)}
                    aria-label="Lock screen"
                    className="flex min-w-[68px] flex-col items-center gap-1.5 text-[12px] font-medium text-white/75"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-white">
                      <LockIcon className="h-6 w-6" strokeWidth={1.8} />
                    </span>
                    <span>Lock</span>
                  </button>
                </div>

                <div className={`flex justify-center ${compact ? 'mt-2.5' : 'mt-4'}`}>
                  <button
                    type="button"
                    onClick={onEndCall}
                    aria-label="End call"
                    className={`flex items-center gap-2.5 rounded-full bg-[#ff4350] px-9 text-[15.5px] font-semibold text-white transition-transform duration-150 active:scale-[0.97] ${
                      compact ? 'h-[48px]' : 'h-[56px]'
                    }`}
                  >
                    <PhoneOffIcon className="h-5 w-5" strokeWidth={2.1} />
                    End
                  </button>
                </div>
              </>
            )}
          </footer>
        </>
      )}

      {/* Audio Route Picker Sheet */}
      {routeSheetOpen && !locked && (
        <div
          className="absolute inset-0 z-30 flex items-end bg-black/65"
          onClick={() => setRouteSheetOpen(false)}
        >
          <div
            className="sheet-panel w-full pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-grip" />
            <div className="px-5 pb-5 pt-4">
              <h3 className="mb-3 text-[15px] font-semibold text-white">Audio output</h3>
              <div className="space-y-1.5">
                {(['Speaker', 'Bluetooth earbuds', 'Phone'] as const).map((r) => {
                  const Icon = r === 'Bluetooth earbuds' ? BluetoothIcon : r === 'Speaker' ? Volume2Icon : SmartphoneIcon;
                  const active = audioRoute === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        onSelectAudioRoute(r);
                        setRouteSheetOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-[14.5px] font-medium ${
                        active ? 'bg-j-cyan/15 text-j-cyan' : 'bg-white/[0.04] text-white/80'
                      }`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.8} />
                      <span className="flex-1">{r}</span>
                      {active && <CheckIcon className="h-4 w-4 text-j-cyan" strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Leave Call Confirmation Modal */}
      {leaveSheetOpen && !locked && (
        <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/70" onClick={() => setLeaveSheetOpen(false)}>
          <div className="sheet-panel w-full max-w-lg px-6 pb-6 pt-5" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip mb-4" />
            <h3 className="text-[18px] font-semibold text-white">Keep this screen open</h3>
            <p className="mt-2 text-[14px] leading-relaxed text-white/60">
              If you leave this screen, your phone turns off the mic and {charName} cannot hear you.
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setLeaveSheetOpen(false);
                  setLocked(true);
                }}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 text-left"
              >
                <LockIcon className="h-5 w-5 shrink-0 text-j-cyan" />
                <div>
                  <div className="text-[14.5px] font-semibold text-white">Lock screen</div>
                  <div className="text-[12px] text-white/50">For your pocket. Touches are ignored</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setLeaveSheetOpen(false)}
                className="btn-ice h-[50px] w-full text-[15px]"
              >
                Stay on call
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaveSheetOpen(false);
                  onEndCall();
                }}
                className="h-11 w-full rounded-full text-[14.5px] font-semibold text-red-400 active:bg-white/[0.06]"
              >
                End call
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Camera Capture & Preview Modal */}
      {cameraOpen && !locked && (
        <CallCameraModal
          charName={charName}
          onClose={() => setCameraOpen(false)}
          onSend={onSendPhoto}
        />
      )}
    </div>
  );
};

interface CallCameraModalProps {
  charName: string;
  onClose: () => void;
  onSend: (file: File, caption: string) => Promise<void>;
}

const CallCameraModal: React.FC<CallCameraModalProps> = ({ charName, onClose, onSend }) => {
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [mode, setMode] = useState<'camera' | 'nocamera' | 'preview' | 'sending' | 'sent'>('camera');
  const [previewUrl, setPreviewUrl] = useState('');
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (mode !== 'camera') return;
    let active = true;
    (async () => {
      stopStream();
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
        if (!active) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      } catch {
        if (active) setMode('nocamera');
      }
    })();
    return () => {
      active = false;
      stopStream();
    };
  }, [facing, mode, stopStream]);

  const snapPhoto = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facing === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setCapturedFile(file);
        setPreviewUrl(URL.createObjectURL(file));
        stopStream();
        setMode('preview');
      },
      'image/jpeg',
      0.9
    );
  };

  const handleSend = async () => {
    if (!capturedFile) return;
    setErr('');
    setMode('sending');
    try {
      await onSend(capturedFile, note);
      setMode('sent');
      window.setTimeout(onClose, 250);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send photo.');
      setMode('preview');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-black pt-safe pb-safe">
      <header className="relative z-10 flex h-14 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => {
            stopStream();
            onClose();
          }}
          aria-label="Close camera"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
        >
          <XIcon className="h-5 w-5" />
        </button>
        {mode === 'camera' ? (
          <button
            type="button"
            onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
            aria-label="Switch camera"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md active:bg-white/20"
          >
            <SwitchCameraIcon className="h-5 w-5" strokeWidth={1.9} />
          </button>
        ) : (
          <span className="h-11 w-11" />
        )}
      </header>

      <div className="relative mt-3 flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {mode === 'camera' && (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-contain ${facing === 'user' ? '-scale-x-100' : ''}`}
          />
        )}
        {mode === 'nocamera' && (
          <div className="flex max-w-[18rem] flex-col items-center text-center">
            <ImageIcon className="h-10 w-10 text-white/40" strokeWidth={1.4} />
            <p className="mt-4 text-[14px] leading-relaxed text-white/70">
              Could not open camera. You can choose a photo from your gallery.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 h-11 rounded-full bg-white px-6 text-[14px] font-semibold text-black active:scale-[0.98]"
            >
              Choose photo
            </button>
          </div>
        )}
        {(mode === 'preview' || mode === 'sending' || mode === 'sent') && previewUrl && (
          <img src={previewUrl} alt="" className="h-full w-full object-contain" />
        )}
        {mode === 'sent' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55">
            <div className="flex flex-col items-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-j-cyan text-black">
                <CheckIcon className="h-7 w-7" strokeWidth={2.6} />
              </span>
              <p className="mt-3 text-[15px] font-semibold text-white">Sent to {charName}</p>
            </div>
          </div>
        )}
      </div>

      <footer className="relative z-10 px-5 pb-6 pt-4">
        {err && <p className="mb-3 text-center text-[12.5px] leading-relaxed text-amber-300/90">{err}</p>}
        {mode === 'camera' && (
          <div className="flex items-center justify-between px-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Choose from gallery"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
            >
              <ImageIcon className="h-5 w-5" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={snapPhoto}
              aria-label="Take photo"
              className="flex h-[76px] w-[76px] items-center justify-center rounded-full border-4 border-white/90 active:scale-95"
            >
              <span className="h-[60px] w-[60px] rounded-full bg-white" />
            </button>
            <span className="h-12 w-12" />
          </div>
        )}
        {(mode === 'preview' || mode === 'sending') && (
          <div className="flex flex-col gap-3">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 300))}
              placeholder={`Ask ${charName} about this… (optional)`}
              enterKeyHint="send"
              onKeyDown={(e) => e.key === 'Enter' && mode === 'preview' && handleSend()}
              disabled={mode === 'sending'}
              className="h-12 w-full rounded-full border border-white/15 bg-white/[0.07] px-5 text-[14px] text-white placeholder:text-white/40 focus:border-white/35 focus:outline-none"
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setCapturedFile(null);
                  setMode('camera');
                }}
                disabled={mode === 'sending'}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-medium text-white/85 active:bg-white/[0.12] disabled:opacity-50"
              >
                <RefreshCwIcon className="h-4 w-4" strokeWidth={2} />
                Retake
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={mode === 'sending'}
                className="flex h-12 flex-[1.4] items-center justify-center gap-2 rounded-full bg-white text-[15px] font-semibold text-black active:scale-[0.98] disabled:opacity-70"
              >
                {mode === 'sending' && <Loader2Icon className="h-4 w-4 animate-spin" />}
                {mode === 'sending' ? 'Sending…' : err ? 'Try again' : 'Send'}
              </button>
            </div>
          </div>
        )}
      </footer>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setCapturedFile(f);
            setPreviewUrl(URL.createObjectURL(f));
            stopStream();
            setMode('preview');
          }
          e.target.value = '';
        }}
      />
    </div>
  );
};
