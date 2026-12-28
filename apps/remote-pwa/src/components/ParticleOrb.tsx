import React, { useEffect, useRef, useState } from 'react';

export type OrbState = 'idle' | 'connecting' | 'live' | 'thinking' | 'speaking' | 'muted' | 'failed';

interface ParticleOrbProps {
  audioLevel: number;
  state: OrbState;
  size?: number;
  hologramSrc?: string;
  avatarEnabled?: boolean;
  onClick?: () => void;
}

export const ParticleOrb: React.FC<ParticleOrbProps> = ({
  audioLevel,
  state,
  size = 216,
  hologramSrc = '',
  avatarEnabled = true,
  onClick,
}) => {
  const ticksRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(audioLevel);
  const [videoReady, setVideoReady] = useState(false);
  levelRef.current = audioLevel;

  useEffect(() => {
    setVideoReady(false);
  }, [hologramSrc]);

  // 48 rotating radial ticks matching desktop + Stonic call orb
  useEffect(() => {
    const canvas = ticksRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rot = 0;
    let raf = 0;
    let last = 0;

    const draw = (now: number) => {
      if (document.hidden) return;
      raf = requestAnimationFrame(draw);
      if (now - last < 1000 / 30) return;
      last = now;
      const w = canvas.width;
      const cx = w / 2;
      const rOut = w * 0.48;
      ctx.clearRect(0, 0, w, w);
      if (!reduced) rot += state === 'speaking' ? 0.015 : state === 'thinking' ? 0.024 : 0.005;
      const rgb = state === 'failed' ? '248,113,113' : state === 'thinking' ? '255,199,0' : '0,229,255';
      for (let i = 0; i < 48; i += 1) {
        const a = rot + (i * Math.PI * 2) / 48;
        const major = i % 4 === 0;
        const rIn = rOut - (major ? 9 : 4.5);
        ctx.strokeStyle = `rgba(${rgb}, ${major ? 0.65 : 0.25})`;
        ctx.lineWidth = major ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cx + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cx + Math.sin(a) * rOut);
        ctx.stroke();
      }
    };

    const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); else raf = requestAnimationFrame(draw); };
    document.addEventListener('visibilitychange', onVis);
    if (!document.hidden) raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVis); };
  }, [state]);

  useEffect(() => {
    if (avatarEnabled && hologramSrc && videoReady) return;
    const canvas = particlesRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pts = Array.from({ length: 180 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 180);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return { x: Math.sin(phi) * Math.cos(theta), y: Math.sin(phi) * Math.sin(theta), z: Math.cos(phi) };
    });
    let angle = 0;
    let raf = 0;
    let last = 0;

    const draw = (now: number) => {
      if (document.hidden) return;
      raf = requestAnimationFrame(draw);
      if (now - last < 1000 / 30) return;
      last = now;
      const w = canvas.width;
      ctx.clearRect(0, 0, w, w);
      const r = w * 0.34 * (1 + Math.min(1, levelRef.current) * 0.22);
      if (!reduced) angle += state === 'speaking' ? 0.025 : 0.008;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const rgb = state === 'failed' ? '248,113,113' : state === 'thinking' ? '255,199,0' : '0,229,255';
      for (const p of pts) {
        const rx = p.x * cosA - p.z * sinA;
        const rz = p.x * sinA + p.z * cosA;
        const depth = (rz + 1.5) / 2.5;
        ctx.fillStyle = `rgba(${rgb}, ${0.22 + depth * 0.72})`;
        ctx.beginPath();
        ctx.arc(w / 2 + rx * r, w / 2 + p.y * r, 1.3 + depth * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    if (!document.hidden) raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [avatarEnabled, hologramSrc, videoReady, state]);

  const innerSize = Math.round(size * 0.8);
  const showVideo = Boolean(avatarEnabled && hologramSrc);

  return (
    <div
      onClick={onClick}
      style={{ position: 'relative', width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: onClick ? 'pointer' : 'default' }}
    >
      <canvas ref={ticksRef} width={size} height={size} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
      <div
        style={{
          position: 'relative',
          width: innerSize,
          height: innerSize,
          borderRadius: 9999,
          overflow: 'hidden',
          border: '1px solid rgba(0,229,255,0.28)',
          boxShadow: '0 0 36px rgba(0,229,255,0.14), inset 0 0 24px rgba(0,229,255,0.12)',
          background: 'radial-gradient(circle, rgba(0,229,255,0.11) 0%, #020608 75%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {(!showVideo || !videoReady) && <canvas ref={particlesRef} width={innerSize} height={innerSize} />}
        {showVideo && (
          <video
            key={hologramSrc}
            src={hologramSrc}
            autoPlay
            loop
            muted
            playsInline
            onPlaying={() => setVideoReady(true)}
            onError={() => setVideoReady(false)}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              mixBlendMode: 'screen',
              transform: 'translateY(6%) scale(1.06)',
              filter: `brightness(${1 + Math.min(0.32, audioLevel * 0.3)}) contrast(1.25)`,
              opacity: videoReady ? 1 : 0,
              transition: 'opacity 0.5s ease',
            }}
          />
        )}
      </div>
    </div>
  );
};
