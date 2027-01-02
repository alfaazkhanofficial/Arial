import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ParticleOrb } from './ParticleOrb';
import { LockIcon, MicIcon, MicOffIcon, PhoneIcon, PictureInPictureIcon, Volume2Icon, VolumeXIcon } from './Icons';
import { canUseCallPip } from '../lib/callPip';
import '../welcome.css';

interface WelcomeOverlayProps {
  open: boolean;
  charName: string;
  pcOnline: boolean;
  hologramSrc: string;
  avatarEnabled: boolean;
  onComplete: (action: 'call' | 'done') => void;
}

type WelcomeStep = 'intro' | 'home' | 'screen' | 'buttons' | 'ready';
type WelcomeLang = 'en' | 'hi-ur';

const STEPS: WelcomeStep[] = ['intro', 'home', 'screen', 'buttons', 'ready'];
const LANG_KEY = 'arial-remote-welcome-lang:v1';

const DUST_PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  x: `${((i * 37 + 11) % 94) + 3}%`,
  s: `${(i % 3) + 1.5}px`,
  d: `${9 + (i % 7) * 2.2}s`,
  delay: `${-((i * 1.3) % 10)}s`,
  o: 0.16 + (i % 4) * 0.08,
  dx: `${((i % 5) - 2) * 14}px`,
}));

function playSoftTone(ctx: AudioContext | null, freq: number, duration = 0.12, gainVal = 0.05) {
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, ctx.currentTime + duration);
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gainVal, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  } catch {}
}

export const WelcomeOverlay: React.FC<WelcomeOverlayProps> = ({
  open,
  charName,
  pcOnline,
  hologramSrc,
  avatarEnabled,
  onComplete,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [lang, setLang] = useState<WelcomeLang>(() => {
    try {
      return window.localStorage.getItem(LANG_KEY) === 'hi-ur' ? 'hi-ur' : 'en';
    } catch {
      return 'en';
    }
  });
  const [settled, setSettled] = useState(false);
  const [awayPreview, setAwayPreview] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const step = STEPS[stepIdx] || 'intro';
  const shortName = charName && charName.length <= 16 ? charName : 'ARIAL';
  const canMinimize = canUseCallPip();

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    setSettled(false);
    setAwayPreview(false);
    return () => {
      try { audioCtxRef.current?.close(); } catch {}
      audioCtxRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setSettled(false);
    const t = window.setTimeout(() => setSettled(true), step === 'home' ? 900 : 650);
    if (step === 'screen') {
      const toggle = window.setInterval(() => setAwayPreview((v) => !v), 2400);
      return () => {
        clearTimeout(t);
        clearInterval(toggle);
      };
    }
    setAwayPreview(false);
    return () => clearTimeout(t);
  }, [open, step]);

  const copy = useMemo(() => {
    if (lang === 'hi-ur') {
      switch (step) {
        case 'intro':
          return {
            title: 'ARIAL',
            line: 'Aapka personal AI companion — seedha aapke PC se, aapki jeb mein.',
            cta: 'Begin',
          };
        case 'home':
          return {
            title: `${shortName} aapke PC par hai`,
            line: 'Aapka phone mic aur speaker ban jata hai.',
            cta: 'Next',
          };
        case 'screen':
          return {
            title: 'Call par app khuli rakhein',
            line: awayPreview ? 'App chhod di. Mic band hai.' : `App khuli hai. ${shortName} sun sakti hai.`,
            cta: 'Next',
          };
        case 'buttons':
          return {
            title: 'Call chalti rakhein',
            line: canMinimize
              ? 'Floating window ke liye Minimize use karein, aur jeb ke liye Lock.'
              : 'Jeb mein touches rokne ke liye Lock button dabain.',
            cta: 'Next',
          };
        case 'ready':
          return {
            title: `${shortName} ko kabhi bhi call karein`,
            line: pcOnline ? 'Bas PC par ARIAL khula rakhein.' : 'Pehle PC par ARIAL kholein, phir call karein.',
            cta: 'Done',
          };
      }
    }

    switch (step) {
      case 'intro':
        return { title: 'ARIAL', line: 'Your personal AI companion, right in your pocket.', cta: 'Begin' };
      case 'home':
        return {
          title: `${shortName} lives on your PC`,
          line: 'Your phone is the mic and speaker.',
          cta: 'Next',
        };
      case 'screen':
        return {
          title: 'Keep the app open on a call',
          line: awayPreview ? 'You left the app. Mic is off.' : `App open. ${shortName} can hear you.`,
          cta: 'Next',
        };
      case 'buttons':
        return {
          title: 'Keep the call going',
          line: canMinimize
            ? 'Minimize keeps a floating window open, or Lock for your pocket.'
            : 'Use Pocket Lock so touches in your pocket are ignored.',
          cta: 'Next',
        };
      case 'ready':
        return {
          title: `Call ${shortName} anytime`,
          line: pcOnline ? 'Just keep ARIAL open on your PC.' : 'Open ARIAL on your PC, then call.',
          cta: 'Done',
        };
    }
  }, [step, shortName, awayPreview, pcOnline, canMinimize, lang]);

  if (!open) return null;

  const ensureAudio = () => {
    if (!soundOn) return null;
    if (!audioCtxRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audioCtxRef.current = new AC();
    }
    return audioCtxRef.current;
  };

  const advance = () => {
    const ctx = ensureAudio();
    playSoftTone(ctx, stepIdx === 0 ? 528 : 440 + stepIdx * 55, 0.14, 0.045);
    if (stepIdx < STEPS.length - 1) {
      setStepIdx((i) => i + 1);
    } else {
      onComplete('done');
    }
  };

  const words = copy.title.split(' ');

  return (
    <div
      className="welcome-root fixed inset-0 z-[65] flex flex-col justify-between overflow-hidden px-6 pb-safe pt-safe text-white"
      role="dialog"
      aria-modal="true"
      aria-label="How calls work"
      data-lit={step !== 'intro' ? 'true' : 'false'}
      style={{ '--welcome-light': step === 'intro' ? 0.35 : step === 'ready' ? 0.72 : 0.55 } as React.CSSProperties}
    >
      <div className="welcome-layer welcome-aurora" />
      <div className="welcome-layer welcome-beam" />
      <div className="welcome-layer welcome-vignette" />
      {step === 'ready' && <div className="welcome-layer welcome-flash" />}
      <div className="welcome-layer welcome-dust">
        {DUST_PARTICLES.map((p, idx) => (
          <i
            key={idx}
            style={
              {
                '--x': p.x,
                '--s': p.s,
                '--d': p.d,
                '--delay': p.delay,
                '--o': p.o,
                '--dx': p.dx,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Top controls */}
      <header className="relative z-10 flex h-14 items-center justify-between">
        <button
          type="button"
          onClick={() => setSoundOn((s) => !s)}
          aria-pressed={soundOn}
          aria-label={soundOn ? 'Mute sound' : 'Sound on'}
          className="flex h-10 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[12px] text-white/70 transition-colors hover:bg-white/[0.08]"
        >
          {soundOn ? <Volume2Icon size={14} className="text-j-cyan" /> : <VolumeXIcon size={14} className="text-white/45" />}
          <span>{soundOn ? 'Sound on' : 'Sound off'}</span>
        </button>

        <button
          type="button"
          onClick={() => onComplete('done')}
          className="rounded-full px-3 py-1.5 text-[13px] font-medium text-white/55 transition-colors hover:text-white"
        >
          Skip
        </button>
      </header>

      {/* Center stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <div
          className="welcome-hero relative mb-6 flex items-center justify-center"
          data-waking={step === 'home' ? 'true' : 'false'}
          data-away={awayPreview ? 'true' : 'false'}
        >
          {step === 'ready' && <div className="welcome-bloom" />}
          <ParticleOrb
            size={step === 'intro' ? 184 : 204}
            audioLevel={step === 'ready' ? 0.35 : 0.12}
            state={awayPreview ? 'muted' : step === 'ready' ? 'speaking' : 'live'}
            hologramSrc={hologramSrc}
            avatarEnabled={avatarEnabled}
          />
          {step === 'screen' && (
            <div className="absolute -bottom-2 flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a1218]/90 px-3 py-1 text-[11.5px] font-medium shadow-lg backdrop-blur">
              {awayPreview ? (
                <>
                  <MicOffIcon size={12} className="text-amber-300" />
                  <span className="text-amber-200">Away</span>
                </>
              ) : (
                <>
                  <MicIcon size={12} className="text-j-cyan" />
                  <span className="text-j-cyan">Listening</span>
                </>
              )}
            </div>
          )}
          {step === 'buttons' && (
            <div className="pointer-events-none absolute -bottom-2 flex justify-center gap-3">
              {canMinimize && (
                <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a1218]/90 px-3 py-1 text-[11.5px] font-medium text-white/80 shadow-lg backdrop-blur">
                  <PictureInPictureIcon size={12} />
                  <span>Minimize</span>
                </div>
              )}
              <div className="flex items-center gap-1.5 rounded-full border border-j-cyan/30 bg-[#0a1218]/90 px-3.5 py-1 text-[11.5px] font-medium text-j-cyan shadow-lg backdrop-blur">
                <LockIcon size={12} />
                <span>Lock</span>
              </div>
            </div>
          )}
        </div>

        {step === 'intro' ? (
          <>
            <img src="/logo.png" alt="ARIAL" className="mb-2 h-9 w-9 rounded-lg object-contain opacity-90" />
            <div className="welcome-mark">ARIAL</div>
            <p className="mt-4 max-w-[260px] text-[14.5px] leading-relaxed text-white/60">{copy.line}</p>
          </>
        ) : (
          <>
            <h2 key={step} className="welcome-title flex flex-wrap justify-center">
              {words.map((w, i) => (
                <span
                  key={`${step}-${i}`}
                  style={
                    {
                      '--at': `${i * 75}ms`,
                      marginRight: i < words.length - 1 ? '0.26em' : 0,
                    } as React.CSSProperties
                  }
                >
                  {w}
                </span>
              ))}
            </h2>
            <p className="mt-3 max-w-[280px] text-[14.5px] leading-relaxed text-white/65">{copy.line}</p>
          </>
        )}
      </main>

      {/* Bottom CTA & Language / Step dots */}
      <footer className="relative z-10 mx-auto flex w-full max-w-[22rem] shrink-0 flex-col gap-3 pb-6">
        {step === 'intro' && (
          <div className="flex justify-center pb-1">
            <div className="inline-flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 text-[12px]">
              {([
                { id: 'en' as const, label: 'English' },
                { id: 'hi-ur' as const, label: 'Hindi / Urdu' },
              ]).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setLang(opt.id);
                    try { window.localStorage.setItem(LANG_KEY, opt.id); } catch {}
                  }}
                  className={`rounded-full px-3 py-1 font-medium transition-colors ${
                    lang === opt.id ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-center gap-1.5 pb-1">
          {STEPS.map((s, idx) => (
            <span
              key={s}
              style={{
                width: idx === stepIdx ? '20px' : '6px',
                height: '6px',
                borderRadius: '9999px',
                backgroundColor:
                  idx === stepIdx
                    ? 'rgb(0, 229, 255)'
                    : idx < stepIdx
                      ? 'rgba(0, 229, 255, 0.45)'
                      : 'rgba(255, 255, 255, 0.2)',
                transition: 'all 300ms ease',
              }}
            />
          ))}
        </div>

        {step === 'ready' ? (
          <div className="flex flex-col gap-2.5">
            {pcOnline && (
              <button
                type="button"
                onClick={() => {
                  playSoftTone(ensureAudio(), 660, 0.16, 0.05);
                  onComplete('call');
                }}
                className="btn-ice h-[54px] w-full gap-2 text-[16px]"
              >
                <PhoneIcon size={18} />
                Call {shortName}
              </button>
            )}
            <button
              type="button"
              onClick={() => onComplete('done')}
              className="welcome-next"
              data-settled={pcOnline ? 'false' : 'true'}
            >
              {pcOnline ? 'Done' : 'Continue'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={advance}
            data-welcome-next="true"
            className="welcome-next"
            data-settled={settled ? 'true' : 'false'}
          >
            {copy.cta}
          </button>
        )}
      </footer>
    </div>
  );
};
