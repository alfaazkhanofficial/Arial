import React, { useEffect, useMemo, useRef, useState } from 'react';
import { OrbState, ParticleOrb } from './ParticleOrb';
import { BrainIcon, CharacterIcon, SettingsIcon } from './Icons';

interface CircuitHeroProps {
  connected: boolean;
  connecting: boolean;
  audioLevel: number;
  hologramSrc: string;
  avatarEnabled: boolean;
  onCall: (() => void) | null;
  callLabel: string;
  onOpenSection: (section: 'memory' | 'character' | 'settings') => void;
}

const NODE_COUNT = 3;
const NODE_HEIGHT = 46;
const GAP_X = 26;
const EDGE_BLEED = 12;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rnd = (v: number) => String(Math.round(v * 10) / 10);

function computeLayout(w: number, h: number) {
  const nodeWidth = Math.round(clamp(w * 0.345, 112, 132));
  const maxRing = w + EDGE_BLEED - nodeWidth - GAP_X;
  const ring = Math.round(clamp(Math.min(w * 0.6, h * 0.3), 150, Math.min(maxRing, 248)));
  const rowStep = clamp(ring * 0.33, NODE_HEIGHT + 10, 76);
  const height = Math.max(ring, NODE_HEIGHT + (NODE_COUNT - 1) * rowStep);
  const ringLeft = w + EDGE_BLEED - ring;
  const ringTop = (height - ring) / 2;
  const cx = ringLeft + ring / 2;
  const cy = height / 2;
  const r = ring / 2;

  const links = Array.from({ length: NODE_COUNT }, (_, idx) => {
    const offset = idx - (NODE_COUNT - 1) / 2;
    const nodeMidY = cy + offset * rowStep;
    const portY = cy + offset * rowStep * 0.52;
    const portX = cx - Math.sqrt(Math.max(0, r * r - (portY - cy) ** 2));
    const startX = nodeWidth;
    const spanX = portX - startX;
    const bendX = Math.min(Math.abs(portY - nodeMidY), Math.max(0, spanX - 8));
    const midX = startX + (spanX - bendX) / 2;
    const path =
      offset === 0
        ? `M${rnd(startX)} ${rnd(nodeMidY)}H${rnd(portX)}`
        : `M${rnd(startX)} ${rnd(nodeMidY)}H${rnd(midX)}L${rnd(midX + bendX)} ${rnd(portY)}H${rnd(portX)}`;
    return {
      nodeTop: nodeMidY - NODE_HEIGHT / 2,
      path,
      portX,
      portY,
    };
  });

  return { height, ring, ringLeft, ringTop, nodeWidth, nodeHeight: NODE_HEIGHT, links };
}

const NODES = [
  { id: 'memory' as const, label: 'Memory', Icon: BrainIcon, color: '#22d9f2' },
  { id: 'character' as const, label: 'Character', Icon: CharacterIcon, color: '#f26d6d' },
  { id: 'settings' as const, label: 'Settings', Icon: SettingsIcon, color: '#9fb2c4' },
];

export const CircuitHero: React.FC<CircuitHeroProps> = ({
  connected,
  connecting,
  audioLevel,
  hologramSrc,
  avatarEnabled,
  onCall,
  callLabel,
  onOpenSection,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState(() =>
    typeof window === 'undefined'
      ? computeLayout(350, 800)
      : computeLayout(Math.min(window.innerWidth - 40, 420), window.innerHeight)
  );

  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) {
        setLayout(computeLayout(el.clientWidth, window.innerHeight));
      }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const orbState: OrbState = connected ? 'live' : connecting ? 'connecting' : 'idle';

  return (
    <div ref={wrapRef} className="relative w-full" style={{ height: layout.height }}>
      <button
        type="button"
        onClick={onCall ?? undefined}
        disabled={!onCall}
        aria-label={callLabel}
        className="absolute flex items-center justify-center rounded-full transition-transform duration-200 active:scale-[0.98] disabled:cursor-default disabled:active:scale-100"
        style={{
          left: layout.ringLeft,
          top: layout.ringTop,
          width: layout.ring,
          height: layout.ring,
        }}
      >
        <ParticleOrb
          size={Math.round(layout.ring / 1.06)}
          audioLevel={audioLevel}
          state={orbState}
          hologramSrc={hologramSrc}
          avatarEnabled={avatarEnabled}
        />
      </button>

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {layout.links.map((lk, i) => {
          const color = connected ? NODES[i].color : '#ffffff';
          return (
            <g key={NODES[i].id} className={`transition-opacity duration-700 ${connected ? 'opacity-100' : 'opacity-30'}`}>
              <path d={lk.path} stroke={color} strokeOpacity={0.6} strokeWidth={1.25} />
              <circle cx={lk.portX} cy={lk.portY} r={3} fill="#05090c" stroke={color} strokeWidth={1.25} />
              {connected && !reducedMotion && (
                <circle r={1.75} fill="#ffffff">
                  <animateMotion path={lk.path} dur="3.4s" begin={`${-i * 1.1}s`} repeatCount="indefinite" />
                  <animate
                    attributeName="opacity"
                    values="0;1;1;0"
                    keyTimes="0;0.15;0.8;1"
                    dur="3.4s"
                    begin={`${-i * 1.1}s`}
                    repeatCount="indefinite"
                  />
                </circle>
              )}
            </g>
          );
        })}
      </svg>

      {NODES.map(({ id, label, Icon, color }, idx) => (
        <button
          key={id}
          type="button"
          onClick={() => onOpenSection(id)}
          className="absolute left-0 flex items-center gap-2 rounded-[14px] border border-white/[0.09] bg-[#0a1218] pl-3 pr-2 text-left transition-colors duration-200 active:bg-[#13202a] min-[380px]:gap-2.5 min-[380px]:pl-3.5"
          style={{
            top: layout.links[idx]?.nodeTop ?? 0,
            width: layout.nodeWidth,
            height: layout.nodeHeight,
          }}
        >
          <Icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} style={{ color }} />
          <span className="truncate text-[13.5px] font-medium text-white/90">{label}</span>
        </button>
      ))}
    </div>
  );
};
