export type PipCallPhase = 'linking' | 'speaking' | 'hearing' | 'thinking' | 'listening' | 'muted' | 'asking' | 'ended';

export interface PipFrameState {
  name: string;
  state: PipCallPhase;
  elapsedSeconds: number;
  muted: boolean;
  audioLevel: number;
}

export interface CallPipOptions {
  getFrame: () => PipFrameState;
  onToggleMute: () => void;
  onHangup: () => void;
  onLeave?: () => void;
}

const PIP_W = 480;
const PIP_H = 720;
const PIP_FPS = 15;
const TICK_MS = Math.round(1000 / PIP_FPS);
const POINT_COUNT = 340;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

let pipCanvas: HTMLCanvasElement | null = null;
let pipVideo: HTMLVideoElement | null = null;
let tickWorker: Worker | null = null;
let tickFallbackTimer: number | null = null;
let activeOptions: CallPipOptions | null = null;
let lastDrawAt = 0;
let pipOpen = false;
const listeners = new Set<() => void>();

export function canUseCallPip(): boolean {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return false;
  if (!document.pictureInPictureEnabled) return false;
  if (typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
  if (typeof HTMLVideoElement === 'undefined' || typeof HTMLVideoElement.prototype.requestPictureInPicture !== 'function') return false;
  return /Android/i.test(navigator.userAgent);
}

export function isCallPipActive(): boolean {
  return pipOpen;
}

export function subscribeCallPip(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setPipOpen(next: boolean) {
  if (pipOpen === next) return;
  pipOpen = next;
  listeners.forEach((fn) => {
    try { fn(); } catch {}
  });
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const rem = String(s % 60).padStart(2, '0');
  return `${m}:${rem}`;
}

function statusMeta(f: PipFrameState): { word: string; icon: 'bars' | 'dots' | 'muted' | 'alert'; time: string } {
  const time = f.elapsedSeconds > 0 ? fmtTime(f.elapsedSeconds) : '';
  if (f.muted || f.state === 'muted') return { word: 'Muted', icon: 'muted', time };
  if (f.state === 'asking') return { word: 'Confirm', icon: 'alert', time };
  if (f.state === 'thinking' || f.state === 'linking') return { word: f.state === 'linking' ? 'Calling…' : 'Thinking', icon: 'dots', time };
  if (f.state === 'speaking') return { word: 'Speaking', icon: 'bars', time };
  return { word: 'Listening', icon: 'bars', time };
}

function drawPipFrame() {
  const ctx = pipCanvas?.getContext('2d', { alpha: false });
  if (!ctx || !activeOptions) return;
  const nowPerf = performance.now();
  if (nowPerf - lastDrawAt < TICK_MS / 2) return;
  lastDrawAt = nowPerf;

  const frame = activeOptions.getFrame();
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const t = reducedMotion ? 0 : nowPerf / 1000;
  const meta = statusMeta(frame);
  const pulse = frame.state === 'speaking' ? 0.55 + Math.sin(t * 6) * 0.25 : frame.state === 'hearing' ? 0.35 + frame.audioLevel * 0.45 : 0.12 + frame.audioLevel * 0.3;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#02060a';
  ctx.fillRect(0, 0, PIP_W, PIP_H);

  const cx = PIP_W / 2;
  const cy = 292;
  const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 380);
  grad.addColorStop(0, `rgba(0, 229, 255, ${(0.09 + pulse * 0.15).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PIP_W, PIP_H);

  // Fibonacci particle orb
  const radius = 154 * (1 + pulse * 0.1);
  const rot = t * 0.28;
  const alphaBase = frame.muted ? 0.65 : 0.92;
  ctx.fillStyle = frame.state === 'asking' ? 'rgb(255, 199, 0)' : 'rgb(0, 229, 255)';
  for (let i = 0; i < POINT_COUNT; i++) {
    const y = 1 - (2 * (i + 0.5)) / POINT_COUNT;
    const rAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * GOLDEN_ANGLE + rot;
    const depth = (Math.sin(theta) * rAtY + 1) / 2;
    const dotR = (2.2 + depth * 3.4) / 2;
    ctx.globalAlpha = alphaBase * (0.14 + depth * 0.76);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(theta) * rAtY * radius, cy + y * radius, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Name
  const label = (frame.name || 'ARIAL').trim().toUpperCase();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  let fontSize = 68;
  while (fontSize > 38) {
    ctx.font = `600 ${fontSize}px "Barlow Condensed", Inter, system-ui, sans-serif`;
    if (ctx.measureText(label).width <= PIP_W - 64) break;
    fontSize -= 4;
  }
  ctx.fillText(label, cx, 610);

  // Status + timer
  ctx.textAlign = 'left';
  ctx.font = '500 38px Inter, system-ui, sans-serif';
  const wordW = ctx.measureText(meta.word).width;
  const timeW = meta.time ? ctx.measureText(meta.time.replace(/\d/g, '0')).width : 0;
  const iconW = 36;
  const gap = 14;
  const totalW = iconW + gap + wordW + (timeW ? gap + timeW : 0);
  let x = (PIP_W - totalW) / 2;

  if (meta.icon === 'muted') {
    ctx.strokeStyle = 'rgb(255, 199, 0)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 6, 646);
    ctx.lineTo(x + 30, 670);
    ctx.stroke();
  } else if (meta.icon === 'dots') {
    ctx.fillStyle = 'rgb(0, 229, 255)';
    for (let c = 0; c < 3; c++) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.cos(t * 4 - c * 0.9));
      ctx.beginPath();
      ctx.arc(x + 6 + c * 12, 658, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.strokeStyle = 'rgb(0, 229, 255)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    const amp = frame.state === 'speaking' ? 1 : frame.state === 'hearing' ? 0.65 : 0.3;
    for (let c = 0; c < 4; c++) {
      const h = 8 + amp * 20 * Math.abs(Math.sin(t * (5 + c * 0.7) + c * 1.9));
      ctx.beginPath();
      ctx.moveTo(x + 4 + c * 9, 658 - h / 2);
      ctx.lineTo(x + 4 + c * 9, 658 + h / 2);
      ctx.stroke();
    }
  }

  x += iconW + gap;
  ctx.fillStyle = frame.muted || meta.icon === 'muted' || meta.icon === 'alert' ? 'rgb(255, 199, 0)' : 'rgba(255, 255, 255, 0.9)';
  ctx.fillText(meta.word, x, 670);
  if (meta.time) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillText(meta.time, x + wordW + gap, 670);
  }
}

function startTicker() {
  stopTicker();
  const fallback = () => {
    tickWorker?.terminate();
    tickWorker = null;
    if (pipOpen && tickFallbackTimer === null) {
      tickFallbackTimer = window.setInterval(drawPipFrame, TICK_MS);
    }
  };
  try {
    const src = `let e=null;self.onmessage=m=>{if(e)clearInterval(e);e=null;const s=Number(m.data);if(s>0)e=setInterval(()=>self.postMessage(null),Math.max(30,s));};`;
    const blob = new Blob([src], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    tickWorker = new Worker(url);
    URL.revokeObjectURL(url);
    tickWorker.onmessage = drawPipFrame;
    tickWorker.onerror = fallback;
    tickWorker.postMessage(TICK_MS);
  } catch {
    fallback();
  }
}

function stopTicker() {
  tickWorker?.terminate();
  tickWorker = null;
  if (tickFallbackTimer !== null) {
    clearInterval(tickFallbackTimer);
    tickFallbackTimer = null;
  }
}

function clearMediaSession() {
  const ms = (navigator as unknown as { mediaSession?: { setActionHandler?: (a: string, h: (() => void) | null) => void } }).mediaSession;
  if (!ms?.setActionHandler) return;
  for (const act of ['togglemicrophone', 'hangup']) {
    try { ms.setActionHandler(act, null); } catch {}
  }
}

function teardownPipInternal() {
  stopTicker();
  clearMediaSession();
  const leaveCb = activeOptions?.onLeave;
  activeOptions = null;
  setPipOpen(false);
  leaveCb?.();
}

export async function startCallPip(options: CallPipOptions): Promise<boolean> {
  if (!canUseCallPip()) return false;
  if (!pipCanvas) {
    pipCanvas = document.createElement('canvas');
    pipCanvas.width = PIP_W;
    pipCanvas.height = PIP_H;
  }
  if (!pipVideo) {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.autoplay = true;
    v.setAttribute('aria-hidden', 'true');
    Object.assign(v.style, {
      position: 'fixed',
      width: '1px',
      height: '1px',
      left: '-10px',
      top: '-10px',
      opacity: '0',
      pointerEvents: 'none',
    });
    v.addEventListener('leavepictureinpicture', () => teardownPipInternal());
    document.body.appendChild(v);
    pipVideo = v;
  }
  activeOptions = options;
  lastDrawAt = 0;
  drawPipFrame();
  if (!pipVideo.srcObject) {
    pipVideo.srcObject = pipCanvas.captureStream(PIP_FPS);
  }
  drawPipFrame();
  try {
    await pipVideo.play();
    if (pipVideo.readyState < HTMLMediaElement.HAVE_METADATA) {
      await new Promise<void>((res) => pipVideo!.addEventListener('loadedmetadata', () => res(), { once: true }));
    }
    await pipVideo.requestPictureInPicture();
  } catch {
    teardownPipInternal();
    return false;
  }

  setPipOpen(true);
  startTicker();
  const ms = (navigator as unknown as {
    mediaSession?: {
      setActionHandler?: (a: string, h: (() => void) | null) => void;
      setMicrophoneActive?: (active: boolean) => Promise<void>;
    };
  }).mediaSession;
  if (ms?.setActionHandler) {
    try { ms.setActionHandler('togglemicrophone', () => activeOptions?.onToggleMute()); } catch {}
    try { ms.setActionHandler('hangup', () => activeOptions?.onHangup()); } catch {}
    try { ms.setMicrophoneActive?.(!options.getFrame().muted)?.catch?.(() => {}); } catch {}
  }
  return true;
}

export function setCallPipMuted(muted: boolean) {
  if (!pipOpen) return;
  try {
    const ms = (navigator as unknown as { mediaSession?: { setMicrophoneActive?: (a: boolean) => Promise<void> } }).mediaSession;
    ms?.setMicrophoneActive?.(!muted)?.catch?.(() => {});
  } catch {}
}

export function stopCallPip() {
  if (typeof document !== 'undefined' && pipVideo && document.pictureInPictureElement === pipVideo) {
    document.exitPictureInPicture?.().catch(() => {});
  }
  teardownPipInternal();
}
