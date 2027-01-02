import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PairedPcRecord,
  computeHmacSha256,
  computeSixDigitSas,
  getOrCreateDeviceIdentity,
  idbClearAll,
  idbGet,
  idbSet,
  sha256Base64Url,
  signWithDeviceKey,
} from './lib/crypto';
import { MAX_FILE_BYTES, prepareCameraPhoto, sendFileInChunks, sha256Hex } from './lib/webrtc';
import {
  disablePushNotifications,
  enablePushNotifications,
  fetchNotifications,
  getNotificationSupportState,
  markNotificationsRead,
  parseNotificationRoute,
} from './lib/push';
import {
  canUseCallPip,
  isCallPipActive,
  setCallPipMuted,
  startCallPip,
  stopCallPip,
  subscribeCallPip,
} from './lib/callPip';
import {
  AudioRoute,
  BeforeInstallPromptEvent,
  CharacterItem,
  ChatMessage,
  ConfirmRequest,
  LinkStatus,
  NoteItem,
  Page,
  PendingAttachment,
  PushNotificationItem,
  RoutineItem,
  UndoState,
} from './types';
import { OrbState } from './components/ParticleOrb';
import { CircuitHero } from './components/CircuitHero';
import { CallOverlay } from './components/CallOverlay';
import { ChatPage } from './components/ChatPage';
import { TasksPage } from './components/TasksPage';
import { NoteEditorPage, NotesPage } from './components/NotesPages';
import { AutomationsPage } from './components/AutomationsPage';
import { NotificationsPage } from './components/NotificationsPage';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import {
  ConfirmActionModal,
  HowCallsWorkSheet,
  MemorySheet,
  ReachIncomingSheet,
  ReachPromptBanner,
  SettingsDialog,
  Sidebar,
  UndoToast,
  UpdateModal,
} from './components/Sheets';
import { BellIcon } from './components/NotificationIcons';
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronRightIcon,
  MenuIcon,
  MessageSquareIcon,
  PhoneIcon,
  PinIcon,
  PlusIcon,
  SettingsIcon,
} from './components/Icons';

const DEFAULT_RELAY =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_RELAY_URL || window.location.origin;
const REACH_ASKED_KEY = 'arial-reach-asked:v1';
const BLOCKED_EXTS = new Set(['exe', 'msi', 'bat', 'cmd', 'ps1', 'vbs', 'vbe', 'jse', 'js', 'sh', 'apk', 'com', 'scr', 'reg', 'dll', 'sys', 'jar']);
const BOOT_TIME_MS = Date.now();

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Read failed'));
    reader.onload = () => {
      const s = String(reader.result || '');
      const idx = s.indexOf(',');
      resolve(idx === -1 ? s : s.slice(idx + 1));
    };
    reader.readAsDataURL(blob);
  });
}

function fmtRelTime(ts: number) {
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (mins < 1) return 'Now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function noteTitle(n: NoteItem) {
  const t = (n.title || '').trim();
  if (t) return t;
  const line = (n.body || '')
    .split('\n')
    .map((s) => s.trim())
    .find(Boolean);
  return line || 'New note';
}

export default function App() {
  const [pairedPc, setPairedPc] = useState<PairedPcRecord | null>(null);
  const [linkStatus, setLinkStatus] = useState<LinkStatus>('idle');
  const [statusError, setStatusError] = useState('');
  const [sasCode, setSasCode] = useState('');
  const [pairInput, setPairInput] = useState('');
  const [pendingPair, setPendingPair] = useState<{
    pcId: string;
    deviceId: string;
    devicePublicKey: string;
    relayUrl: string;
  } | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  // Navigation & Sheets
  const [page, setPage] = useState<Page>(() => {
    if (typeof window === 'undefined') return 'home';
    return parseNotificationRoute(window.location.search, 'home').page;
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<'all' | 'character'>('all');
  const [howCallsOpen, setHowCallsOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(() => {
    try {
      if (window.location.hash.includes('pc=')) return false;
      return window.localStorage.getItem('arial-remote-welcome:v1') !== '1';
    } catch {
      return false;
    }
  });

  // Call overlay
  const [inCall, setInCall] = useState(false);
  const [callState, setCallState] = useState<OrbState>('idle');
  const [muted, setMuted] = useState(false);
  const [audioRoute, setAudioRoute] = useState<AudioRoute>('Speaker');
  const [audioLevel, setAudioLevel] = useState(0);
  const [caption, setCaption] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);
  const [pcBusyPrompt, setPcBusyPrompt] = useState(false);

  // Chat
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toolStatus, setToolStatus] = useState('');
  const [historyItems, setHistoryItems] = useState<Array<{ id: string; title: string; updatedAt: number }>>([]);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);

  // Tasks, Notes, Routines
  const [items, setItems] = useState<NoteItem[]>([]);
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [undoToast, setUndoToast] = useState<UndoState | null>(null);

  // Character & Avatar
  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [activeCharId, setActiveCharId] = useState('female_girlfriend');
  const [look, setLook] = useState<'waves' | 'bob' | 'silk'>('waves');
  const [avatarOn, setAvatarOn] = useState(true);

  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [notifications, setNotifications] = useState<PushNotificationItem[]>([]);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [notifsLoading, setNotifsLoading] = useState(false);
  const [notifsError, setNotifsError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));

  // Stonic-parity PWA update, PiP & Reach prompt states
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const [swUpdating, setSwUpdating] = useState(false);
  const [swDismissed, setSwDismissed] = useState(false);
  const [pipActive, setPipActive] = useState(() => isCallPipActive());
  const [reachPromptOpen, setReachPromptOpen] = useState(false);
  const [reachPromptBusy, setReachPromptBusy] = useState(false);
  const [reachPromptErr, setReachPromptErr] = useState<string | null>(null);
  const [reachIncoming, setReachIncoming] = useState<{ title: string; body: string; at: number } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('reach') !== '1') return null;
      return {
        title: sp.get('n') || 'ARIAL',
        body: sp.get('m') || '',
        at: Number(sp.get('t')) || Date.now(),
      };
    } catch {
      return null;
    }
  });
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const userTouchedRef = useRef(false);
  const mutedStateRef = useRef(false);
  const callStateRef = useRef<OrbState>('idle');
  const audioLevelRef = useRef(0);
  const callSecondsRef = useRef(0);
  const charNameRef = useRef('ARIAL');
  const confirmReqRef = useRef<ConfirmRequest | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const ctrlRef = useRef<RTCDataChannel | null>(null);
  const filesRef = useRef<RTCDataChannel | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const reconnectRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const speechRecRef = useRef<{ abort?: () => void; stop?: () => void } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const aiSpeakingRef = useRef(false);
  const inCallRef = useRef(false);
  const mutedRef = useRef(false);
  const suppressVadUntilRef = useRef(0);
  const discardNextRecordingRef = useRef(false);
  const unmuteEchoTimerRef = useRef<number | null>(null);
  const sendCallTurnRef = useRef<(payload: Record<string, unknown>) => void>(() => {});

  const pcOnline = linkStatus === 'ready';
  const todos = useMemo(() => items.filter((i) => i.kind === 'todo' && !i.deleted_at), [items]);
  const notes = useMemo(
    () =>
      items
        .filter((i) => i.kind === 'note' && !i.deleted_at)
        .sort((a, b) => (Boolean(a.pinned) !== Boolean(b.pinned) ? (a.pinned ? -1 : 1) : b.updated_at - a.updated_at)),
    [items]
  );

  const todayStart = startOfDay(new Date());
  const openTodos = useMemo(() => todos.filter((t) => !t.done), [todos]);
  const doneTodayCount = useMemo(
    () => todos.filter((t) => t.done && startOfDay(new Date(t.updated_at)) === todayStart).length,
    [todos, todayStart]
  );
  const totalToday = openTodos.length + doneTodayCount;
  const todoProgressPct = totalToday === 0 ? 0 : Math.round((doneTodayCount / totalToday) * 100);

  const activeChar = characters.find((c) => c.id === activeCharId);
  const charName = activeChar?.character || activeChar?.name || (pairedPc ? 'ARIAL' : 'ARIAL');
  const relayBase = (pairedPc?.relayUrl || DEFAULT_RELAY).replace(/\/$/, '');
  const hologramSrc = `${relayBase}/hologram/${look}.mp4`;

  charNameRef.current = charName;
  mutedStateRef.current = muted;
  callStateRef.current = callState;
  audioLevelRef.current = audioLevel;
  callSecondsRef.current = callSeconds;
  confirmReqRef.current = confirmReq;

  useEffect(() => subscribeCallPip(() => setPipActive(isCallPipActive())), []);

  const applySwUpdate = useCallback(() => {
    setSwUpdating(true);
    window.setTimeout(() => window.location.reload(), 4000);
    const waiting = swRegRef.current?.waiting;
    if (waiting) {
      try { waiting.postMessage({ type: 'SKIP_WAITING' }); return; } catch {}
    }
    window.location.reload();
  }, []);

  const checkSwUpdate = useCallback(async () => {
    try {
      await swRegRef.current?.update?.();
      if (swRegRef.current?.waiting) {
        setSwDismissed(false);
        setSwUpdateReady(true);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onTouch = () => { userTouchedRef.current = true; };
    window.addEventListener('pointerdown', onTouch, { once: true, capture: true });
    let reloading = false;
    const onCtrlChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onCtrlChange);

    const handleWaiting = () => {
      const quickSilent =
        Date.now() - BOOT_TIME_MS < 15_000 &&
        !userTouchedRef.current &&
        !inCallRef.current &&
        !window.location.search.includes('reach=');
      if (quickSilent) {
        applySwUpdate();
      } else {
        setSwUpdateReady(true);
      }
    };

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        swRegRef.current = reg;
        if (reg.waiting) handleWaiting();
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              handleWaiting();
            }
          });
        });
      })
      .catch(() => {});

    const interval = window.setInterval(() => {
      if (navigator.onLine !== false) swRegRef.current?.update?.().catch(() => {});
    }, 30 * 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        swRegRef.current?.update?.().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      window.removeEventListener('pointerdown', onTouch, true);
      navigator.serviceWorker.removeEventListener('controllerchange', onCtrlChange);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [applySwUpdate]);

  useEffect(() => {
    const sup = getNotificationSupportState();
    let asked = false;
    try { asked = window.localStorage.getItem(REACH_ASKED_KEY) === '1'; } catch {}
    const eligible =
      !asked &&
      pcOnline &&
      !inCall &&
      !welcomeOpen &&
      !reachIncoming &&
      sup.supported &&
      sup.permission === 'default';
    if (!eligible) {
      if (!reachPromptBusy) setReachPromptOpen(false);
      return;
    }
    const timer = window.setTimeout(() => setReachPromptOpen(true), 6000);
    return () => window.clearTimeout(timer);
  }, [pcOnline, inCall, welcomeOpen, reachIncoming, reachPromptBusy, notifStatus]);

  const loadNotifications = useCallback(async (record: PairedPcRecord | null) => {
    if (!record) return;
    setNotifsLoading(true);
    setNotifsError(null);
    try {
      const res = await fetchNotifications(record, 60);
      const list = Array.isArray(res.items) ? res.items : [];
      setNotifications(list);
      setUnreadNotifs(Number(res.unreadCount || list.filter((x) => !x.readAt).length));
      idbSet('notifications_cache', list).catch(() => {});
    } catch (err) {
      setNotifsError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setNotifsLoading(false);
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'arial-notification-open') {
        if (String(data.route || '').includes('reach=1')) {
          setReachIncoming({
            title: String(data.title || 'ARIAL'),
            body: String(data.body || ''),
            at: Number(data.at) || Date.now(),
          });
        } else {
          const parsed = parseNotificationRoute(data.route, 'notifications');
          setSidebarOpen(false);
          setSettingsOpen(false);
          setPage(parsed.page);
        }
        if (data.eventId && pairedPc) {
          markNotificationsRead(pairedPc, [String(data.eventId)]).catch(() => {});
          setNotifications((prev) =>
            prev.map((n) => (n.eventId === data.eventId && !n.readAt ? { ...n, readAt: Date.now() } : n))
          );
          setUnreadNotifs((c) => Math.max(0, c - 1));
        }
        if (pairedPc) loadNotifications(pairedPc);
      } else if (data.type === 'arial-notification-push') {
        if (pairedPc) loadNotifications(pairedPc);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [pairedPc, loadNotifications]);

  useEffect(() => {
    if (pairedPc && page === 'notifications') {
      loadNotifications(pairedPc);
    }
  }, [pairedPc, page, loadNotifications]);

  // Install prompt listener
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    if (standalone) setIsInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    });
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  // Load IDB cache & connect
  useEffect(() => {
    (async () => {
      const [saved, cachedItems, cachedMsgs, cachedRoutines, cachedChar, cachedNotifs] = await Promise.all([
        idbGet<PairedPcRecord>('paired_pc'),
        idbGet<NoteItem[]>('notes_cache'),
        idbGet<ChatMessage[]>('last_chat'),
        idbGet<RoutineItem[]>('routines_cache'),
        idbGet<{ activeCharId?: string; look?: 'waves' | 'bob' | 'silk'; characters?: CharacterItem[] }>('char_cache'),
        idbGet<PushNotificationItem[]>('notifications_cache'),
      ]);
      if (cachedItems) setItems(cachedItems);
      if (cachedMsgs) setMessages(cachedMsgs);
      if (cachedRoutines) setRoutines(cachedRoutines);
      if (cachedNotifs) {
        setNotifications(cachedNotifs);
        setUnreadNotifs(cachedNotifs.filter((x) => !x.readAt).length);
      }
      if (saved) loadNotifications(saved);
      if (cachedChar?.characters) setCharacters(cachedChar.characters);
      if (cachedChar?.activeCharId) setActiveCharId(cachedChar.activeCharId);
      if (cachedChar?.look === 'waves' || cachedChar?.look === 'bob' || cachedChar?.look === 'silk') setLook(cachedChar.look);

      const hashStr = window.location.hash.startsWith('#pc=') ? window.location.hash.slice(1) : '';
      const hashPcId = hashStr ? new URLSearchParams(hashStr).get('pc') || '' : '';
      if (hashPcId && (!saved || saved.pcId !== hashPcId || hashStr.includes('&s='))) {
        const href = window.location.href;
        setPairInput(href);
        await submitPairingFromUrl(href);
        window.history.replaceState(null, '', window.location.pathname);
      } else if (saved) {
        setPairedPc(saved);
        connectRelay(saved);
      }
    })();
    return () => {
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      wsRef.current?.close();
    };
  }, []);

  // Call duration timer
  useEffect(() => {
    if (!inCall) return;
    const t = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [inCall]);

  // Poll pending pair
  useEffect(() => {
    if (!pendingPair || pairedPc) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch(
          `${pendingPair.relayUrl}/v1/pair/${encodeURIComponent(pendingPair.pcId)}/status?deviceId=${encodeURIComponent(pendingPair.deviceId)}`
        );
        const data = await res.json();
        if (cancelled || !data?.ok || data.pending) return;
        if (data.approved) {
          const pcRecord: PairedPcRecord = {
            pcId: pendingPair.pcId,
            pcPublicKey: data.pcPublicKey || '',
            pcName: data.pcName || 'Windows PC',
            deviceId: pendingPair.deviceId,
            devicePublicKey: pendingPair.devicePublicKey,
            relayUrl: pendingPair.relayUrl,
          };
          await idbSet('paired_pc', pcRecord);
          setPairedPc(pcRecord);
          setPendingPair(null);
          setSasCode('');
          connectRelay(pcRecord);
          loadNotifications(pcRecord);
        } else {
          setPendingPair(null);
          setSasCode('');
          setStatusError('Pairing denied on your PC.');
        }
      } catch {}
    };
    const id = window.setInterval(poll, 1500);
    poll();
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pendingPair, pairedPc]);

  const sendCtrl = useCallback((type: string, payload: Record<string, unknown> = {}) => {
    const raw = JSON.stringify({ v: 1, id: crypto.randomUUID(), type, ts: Date.now(), replyTo: null, payload });
    // Prefer the authenticated Cloudflare WebSocket relay: WebRTC DataChannels
    // frequently stall on mobile 5G NATs or drop larger audio/chat frames.
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'relay.ctrl', raw }));
      return true;
    }
    const dc = ctrlRef.current;
    if (dc && dc.readyState === 'open') {
      try {
        dc.send(raw);
        return true;
      } catch {}
    }
    return false;
  }, []);

  const showUndo = useCallback((message: string, undoFn: () => void) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    const id = Date.now();
    const until = id + 4500;
    setUndoToast({ id, message, until, undo: undoFn });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast((cur) => (cur?.id === id ? null : cur));
    }, 4500);
  }, []);

  function handleIncomingCtrl(env: { id: string; type: string; payload: Record<string, unknown> }) {
    if (env.type === 'chat.delta') {
      const delta = String(env.payload.delta || '');
      setCallState('speaking');
      setAudioLevel(0.75);
      setCaption((prev) => (prev + delta).slice(-140));
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        const next =
          last?.role === 'assistant' && last.streaming
            ? [...prev.slice(0, -1), { ...last, text: last.text + delta }]
            : [...prev, { id: env.id, role: 'assistant' as const, text: delta, streaming: true, ts: Date.now() }];
        idbSet('last_chat', next.map((m) => ({ ...m, streaming: false }))).catch(() => {});
        return next;
      });
    } else if (env.type === 'chat.done') {
      const fullText = String(env.payload.text || '');
      const spoken = Boolean(env.payload.spoken || inCallRef.current);
      setToolStatus('');
      setAudioLevel(0.15);
      if (!inCallRef.current) {
        setCallState((cur) => (cur === 'idle' ? 'idle' : 'live'));
      }
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        const next =
          last?.role === 'assistant' && last.streaming
            ? [...prev.slice(0, -1), { ...last, text: fullText || last.text, streaming: false, ts: last.ts || Date.now(), spoken: last.spoken || spoken }]
            : fullText
              ? [...prev, { id: env.id, role: 'assistant' as const, text: fullText, streaming: false, ts: Date.now(), spoken }]
              : prev;
        idbSet('last_chat', next).catch(() => {});
        return next;
      });
    } else if (env.type === 'chat.tool_status') {
      setToolStatus(String(env.payload.label || ''));
      setCallState('thinking');
    } else if (env.type === 'history.list') {
      setHistoryItems((env.payload.items as Array<{ id: string; title: string; updatedAt: number }>) || []);
    } else if (env.type === 'history.get') {
      const conv = env.payload.conversation as { messages?: ChatMessage[] } | null;
      if (conv?.messages) setMessages(conv.messages);
    } else if (env.type === 'character.list') {
      const list = (env.payload.characters as CharacterItem[]) || [];
      const nextCharId = typeof env.payload.activeCharacterId === 'string' ? env.payload.activeCharacterId : activeCharId;
      const nextLook = env.payload.look === 'waves' || env.payload.look === 'bob' || env.payload.look === 'silk' ? env.payload.look : look;
      setCharacters(list);
      setActiveCharId(nextCharId);
      setLook(nextLook);
      idbSet('char_cache', { characters: list, activeCharId: nextCharId, look: nextLook }).catch(() => {});
    } else if (env.type === 'sync.changed') {
      setItems((prev) => {
        const map = new Map(prev.map((n) => [n.id, n]));
        for (const item of (env.payload.items as NoteItem[]) || []) map.set(item.id, item);
        const merged = [...map.values()].filter((i) => !i.deleted_at);
        idbSet('notes_cache', merged).catch(() => {});
        return merged;
      });
    } else if (env.type === 'automations.list') {
      const list = (env.payload.items as RoutineItem[]) || [];
      setRoutines(list);
      idbSet('routines_cache', list).catch(() => {});
    } else if (env.type === 'automations.triggered') {
      const name = String(env.payload.name || 'Routine');
      const reply = String(env.payload.text || '');
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(name, { body: reply.slice(0, 120) });
      }
      if (reply) {
        setMessages((prev) => {
          const next = [...prev, { id: env.id, role: 'assistant' as const, text: `**${name}**\n\n${reply}` }];
          idbSet('last_chat', next).catch(() => {});
          return next;
        });
      }
    } else if (env.type === 'confirm.request') {
      setConfirmReq(env.payload as unknown as ConfirmRequest);
    } else if (env.type === 'call.ready') {
      setCallState(mutedRef.current ? 'muted' : 'live');
    } else if (env.type === 'call.state') {
      const st = String(env.payload.state || '');
      if (st === 'thinking') setCallState('thinking');
      else if (st === 'ended') {
        stopCallVoicePipeline();
        setInCall(false);
        setCallState('idle');
      }
    } else if (env.type === 'call.audio') {
      playSpokenReply(
        String(env.payload.text || ''),
        String(env.payload.audioBase64 || ''),
        String(env.payload.mimeType || 'audio/wav')
      );
    } else if (env.type === 'error') {
      if (env.payload.code === 'pc_busy') setPcBusyPrompt(true);
      else setStatusError(String(env.payload.message || 'PC error'));
    }
  }

  async function submitPairingFromUrl(rawInput: string) {
    setStatusError('');
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) {
      setStatusError('Scan the QR code from Settings → ARIAL Remote on your PC.');
      return;
    }
    let pcId = '';
    let secret = '';
    let pcKeyHash = '';
    let targetOrigin = DEFAULT_RELAY;
    try {
      let hashStr = '';
      if (trimmed.startsWith('#')) hashStr = trimmed.slice(1);
      else if (trimmed.startsWith('pc=')) hashStr = trimmed;
      else {
        const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
        targetOrigin = parsed.origin || DEFAULT_RELAY;
        hashStr = (parsed.hash || parsed.search || '').replace(/^[#?]/, '');
      }
      const p = new URLSearchParams(hashStr);
      pcId = p.get('pc') || '';
      secret = p.get('s') || '';
      pcKeyHash = p.get('k') || '';
    } catch {
      setStatusError('Invalid pairing link format — click New QR Code on your PC.');
      return;
    }
    if (!pcId || !secret) {
      setStatusError('Pairing link is missing PC credentials — click New QR Code on your PC.');
      return;
    }
    if (!window.crypto?.subtle) {
      setStatusError('HTTPS connection required (use your trycloudflare.com QR link).');
      return;
    }
    try {
      const identity = await getOrCreateDeviceIdentity();
      const hmac = await computeHmacSha256(secret, `${identity.publicKeySpki}||${pcId}`);
      const resp = await fetch(`${targetOrigin}/v1/pair/${encodeURIComponent(pcId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: identity.deviceId,
          publicKey: identity.publicKeySpki,
          name: /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone' : 'Android Phone',
          hmac,
        }),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        setStatusError(
          resp.status === 403
            ? 'Code expired — click New QR Code on your PC'
            : errData.error === 'pc_offline'
              ? 'PC connecting — tap Connect in 2 seconds'
              : `Relay error (${resp.status})`
        );
        return;
      }
      const phoneKeyHash = await sha256Base64Url(identity.publicKeySpki);
      setSasCode(await computeSixDigitSas(pcKeyHash, phoneKeyHash));
      setPendingPair({ pcId, deviceId: identity.deviceId, devicePublicKey: identity.publicKeySpki, relayUrl: targetOrigin });
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to connect.');
    }
  }

  function resetUiState() {
    setPairedPc(null);
    setLinkStatus('idle');
    setPage('home');
    setCharacters([]);
    setActiveCharId('female_girlfriend');
    setLook('waves');
    setAvatarOn(true);
    setItems([]);
    setMessages([]);
    setRoutines([]);
    setHistoryItems([]);
    setInCall(false);
    setSettingsOpen(false);
    setMemoryOpen(false);
  }

  function disconnectRelay() {
    if (reconnectRef.current) {
      clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    ctrlRef.current = null;
    filesRef.current = null;
  }

  async function connectRelay(pc: PairedPcRecord) {
    disconnectRelay();
    const savedPc = await idbGet<PairedPcRecord>('paired_pc');
    if (!savedPc || savedPc.pcId !== pc.pcId) return;
    setLinkStatus('connecting');
    const identity = await getOrCreateDeviceIdentity();
    const wsBase = pc.relayUrl.replace(/^http(s?):/, 'ws$1:');
    const ws = new WebSocket(`${wsBase}/v1/pc/${encodeURIComponent(pc.pcId)}/ws?role=phone&deviceId=${encodeURIComponent(identity.deviceId)}`);
    wsRef.current = ws;
    ws.onmessage = async (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.type === 'auth.challenge') {
        const sig = await signWithDeviceKey(identity.keyPair.privateKey, `phone:${identity.deviceId}:${msg.nonce}`);
        ws.send(JSON.stringify({ type: 'auth.response', nonce: msg.nonce, signature: sig }));
      } else if (msg.type === 'presence') {
        if (msg.role && msg.role !== 'pc') return;
        const online = Boolean(msg.online);
        setLinkStatus(online ? 'ready' : 'offline');
        if (online) {
          setStatusError('');
          sendCtrl('hello', { role: 'phone', protocolVersion: 1, capabilities: ['voice', 'files', 'sync', 'automations'] });
          sendCtrl('character.list', {});
          sendCtrl('sync.pull', { sinceRev: 0 });
          sendCtrl('history.list', {});
          sendCtrl('automations.list', {});
        }
      } else if (msg.type === 'relay.ctrl' && msg.raw) {
        handleIncomingCtrl(JSON.parse(String(msg.raw)));
      } else if (msg.type === 'device.revoked') {
        await disablePushNotifications(null).catch(() => {});
        disconnectRelay();
        const curPc = await idbGet<PairedPcRecord>('paired_pc');
        if (curPc && curPc.pcId === pc.pcId) {
          await idbClearAll();
        }
        setNotifications([]);
        setUnreadNotifs(0);
        resetUiState();
        setStatusError('This phone was removed from your PC');
      } else if (msg.type === 'notify.received' && msg.notification) {
        const incoming = msg.notification as PushNotificationItem;
        setNotifications((prev) => {
          if (prev.some((x) => x.eventId === incoming.eventId)) return prev;
          const next = [incoming, ...prev].slice(0, 100);
          idbSet('notifications_cache', next).catch(() => {});
          setUnreadNotifs(next.filter((x) => !x.readAt).length);
          return next;
        });
      } else if (msg.type === 'signal.answer' && pcRef.current) {
        await pcRef.current.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).catch(() => {});
      } else if (msg.type === 'signal.ice' && pcRef.current && msg.candidate) {
        await pcRef.current.addIceCandidate(msg.candidate).catch(() => {});
      }
    };
    ws.onclose = () => {
      setLinkStatus('offline');
      reconnectRef.current = window.setTimeout(() => connectRelay(pc), 4000);
    };
  }

  async function startPeerConnection(ws: WebSocket, privKey: CryptoKey) {
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }],
    });
    pcRef.current = peer;
    peer.addTransceiver('audio', { direction: 'sendrecv' });
    const ctrl = peer.createDataChannel('ctrl', { ordered: true });
    const files = peer.createDataChannel('files', { ordered: true });
    ctrlRef.current = ctrl;
    filesRef.current = files;
    ctrl.onmessage = (ev) => handleIncomingCtrl(JSON.parse(String(ev.data)));
    peer.onicecandidate = (ev) => {
      if (ev.candidate && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'signal.ice', candidate: ev.candidate }));
    };
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    const sig = await signWithDeviceKey(privKey, offer.sdp || '');
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'signal.offer', sdp: offer.sdp, sig }));
  }

  function stopCallVoicePipeline() {
    inCallRef.current = false;
    aiSpeakingRef.current = false;
    discardNextRecordingRef.current = true;
    stopCallPip();
    if (unmuteEchoTimerRef.current) {
      clearTimeout(unmuteEchoTimerRef.current);
      unmuteEchoTimerRef.current = null;
    }
    if (vadTimerRef.current) {
      clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    try {
      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') mediaRecRef.current.stop();
    } catch {}
    mediaRecRef.current = null;
    try { speechRecRef.current?.abort?.(); } catch {}
    speechRecRef.current = null;
    try { micStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
    micStreamRef.current = null;
    try { audioCtxRef.current?.close(); } catch {}
    audioCtxRef.current = null;
    try { playbackSourceRef.current?.stop(); } catch {}
    playbackSourceRef.current = null;
    try { playbackCtxRef.current?.close(); } catch {}
    playbackCtxRef.current = null;
    try { activeAudioElRef.current?.pause(); } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
  }

  function startSpeechRecognitionLoop(onFallbackToVad: () => void) {
    const win = window as unknown as {
      SpeechRecognition?: new () => Record<string, any>;
      webkitSpeechRecognition?: new () => Record<string, any>;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      onFallbackToVad();
      return;
    }
    const launch = () => {
      if (!inCallRef.current || mutedRef.current || aiSpeakingRef.current) return;
      try {
        const rec = new SR();
        speechRecRef.current = rec;
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || 'en-US';
        rec.onresult = (ev: any) => {
          if (!inCallRef.current || mutedRef.current || aiSpeakingRef.current || Date.now() < suppressVadUntilRef.current) return;
          let interim = '';
          let finalText = '';
          for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
            const tr = ev.results[i][0]?.transcript || '';
            if (ev.results[i].isFinal) finalText += tr;
            else interim += tr;
          }
          if (interim.trim()) setCaption(interim.trim());
          if (finalText.trim()) {
            const clean = finalText.trim();
            suppressVadUntilRef.current = Date.now() + 1400;
            try {
              if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') mediaRecRef.current.stop();
            } catch {}
            setCaption(clean);
            setCallState('thinking');
            sendCallTurnRef.current({ text: clean });
          }
        };
        rec.onerror = (ev: any) => {
          const errCode = String(ev?.error || '');
          if (errCode !== 'no-speech' && errCode !== 'aborted') {
            speechRecRef.current = null;
          }
          onFallbackToVad();
        };
        rec.onend = () => {
          if (inCallRef.current && !mutedRef.current && !aiSpeakingRef.current && speechRecRef.current === rec) {
            window.setTimeout(launch, 250);
          }
        };
        rec.start();
      } catch {
        onFallbackToVad();
      }
    };
    launch();
  }

  function startCallVoicePipeline(stream: MediaStream) {
    micStreamRef.current = stream;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);

    // Always enable adaptive RMS VAD + MediaRecorder backup so voice calls capture
    // speech reliably even when Web SpeechRecognition stalls or returns no-speech.
    let vadActive = true;
    let noiseFloor = 0.004;
    let recordingChunks: Blob[] = [];
    let speechStartedAt = 0;
    let lastVoiceAt = 0;

    const enableVad = () => {
      vadActive = true;
    };

    vadTimerRef.current = window.setInterval(() => {
      if (!inCallRef.current) return;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      if (!mediaRecRef.current && rms < 0.03) {
        noiseFloor = Math.min(0.018, noiseFloor * 0.94 + rms * 0.06);
      }
      if (!aiSpeakingRef.current) setAudioLevel(mutedRef.current ? 0 : Math.min(1, rms * 6));

      if (!vadActive || mutedRef.current || aiSpeakingRef.current || typeof MediaRecorder === 'undefined') return;
      const now = Date.now();
      const speechThreshold = Math.max(0.012, noiseFloor * 2.4);
      if (rms > speechThreshold) {
        lastVoiceAt = now;
        if (!mediaRecRef.current && now >= suppressVadUntilRef.current) {
          try {
            recordingChunks = [];
            speechStartedAt = now;
            const mr = new MediaRecorder(stream);
            mediaRecRef.current = mr;
            mr.ondataavailable = (ev) => { if (ev.data.size > 0) recordingChunks.push(ev.data); };
            mr.onstop = async () => {
              const recorded = recordingChunks;
              recordingChunks = [];
              mediaRecRef.current = null;
              if (discardNextRecordingRef.current) {
                discardNextRecordingRef.current = false;
                return;
              }
              if (!inCallRef.current || mutedRef.current || aiSpeakingRef.current || recorded.length === 0) return;
              // Allow any pending SpeechRecognition final transcript 280ms to claim the utterance cleanly.
              await new Promise((r) => window.setTimeout(r, 280));
              if (!inCallRef.current || mutedRef.current || aiSpeakingRef.current || Date.now() < suppressVadUntilRef.current) return;
              const rawMime = (mr.mimeType || 'audio/webm').split(';')[0].trim();
              const blob = new Blob(recorded, { type: rawMime || 'audio/webm' });
              if (blob.size < 900) return;
              setCallState('thinking');
              setCaption('Listening processed…');
              const b64 = await blobToBase64(blob);
              sendCallTurnRef.current({ audioBase64: b64, audioMime: rawMime || 'audio/webm' });
            };
            mr.start();
            setCaption('Hearing you…');
          } catch {}
        }
      } else if (mediaRecRef.current && (now - lastVoiceAt > 900 || now - speechStartedAt > 12000)) {
        try { mediaRecRef.current.stop(); } catch {}
      }
    }, 80);

    startSpeechRecognitionLoop(enableVad);
  }

  function playSpokenReply(text: string, audioBase64: string, mimeType: string) {
    if (unmuteEchoTimerRef.current) {
      clearTimeout(unmuteEchoTimerRef.current);
      unmuteEchoTimerRef.current = null;
    }
    aiSpeakingRef.current = true;
    suppressVadUntilRef.current = Date.now() + 60_000;
    // Mute microphone tracks & discard any in-progress capture so ARIAL never hears its own voice.
    try { micStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = false; }); } catch {}
    try { speechRecRef.current?.abort?.(); } catch {}
    speechRecRef.current = null;
    try {
      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
        discardNextRecordingRef.current = true;
        mediaRecRef.current.stop();
      }
    } catch {}
    try { playbackSourceRef.current?.stop(); } catch {}
    playbackSourceRef.current = null;
    try { activeAudioElRef.current?.pause(); } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
    setCallState('speaking');
    setAudioLevel(0.75);
    if (text) setCaption(text);

    const finishSpeaking = () => {
      aiSpeakingRef.current = false;
      playbackSourceRef.current = null;
      suppressVadUntilRef.current = Date.now() + 650;
      if (!inCallRef.current) return;
      setCallState(mutedRef.current ? 'muted' : 'live');
      setAudioLevel(0.12);
      if (!mutedRef.current) {
        unmuteEchoTimerRef.current = window.setTimeout(() => {
          unmuteEchoTimerRef.current = null;
          if (!inCallRef.current || mutedRef.current || aiSpeakingRef.current) return;
          try { micStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = true; }); } catch {}
          startSpeechRecognitionLoop(() => {});
        }, 380);
      }
    };

    const speakWithBrowserTts = () => {
      if (text && typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          const u = new SpeechSynthesisUtterance(text);
          u.onend = finishSpeaking;
          u.onerror = () => window.setTimeout(finishSpeaking, 1200);
          window.speechSynthesis.speak(u);
          return;
        } catch {}
      }
      window.setTimeout(finishSpeaking, 1500);
    };

    if (audioBase64) {
      try {
        const bin = atob(audioBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);

        // Prefer gesture-unlocked Web Audio AudioContext for reliable mobile playback
        const pCtx = playbackCtxRef.current as AudioContext | null;
        if (pCtx) {
          (pCtx.state === 'suspended' ? pCtx.resume() : Promise.resolve())
            .then(() => pCtx.decodeAudioData(bytes.buffer.slice(0)))
            .then((decoded: AudioBuffer) => {
              if (!inCallRef.current) { finishSpeaking(); return; }
              const src = pCtx.createBufferSource();
              src.buffer = decoded;
              src.connect(pCtx.destination);
              playbackSourceRef.current = src;
              src.onended = finishSpeaking;
              src.start(0);
            })
            .catch(() => {
              const url = URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/wav' }));
              const el = activeAudioElRef.current || new Audio();
              activeAudioElRef.current = el;
              el.src = url;
              el.onended = () => { URL.revokeObjectURL(url); finishSpeaking(); };
              el.onerror = () => { URL.revokeObjectURL(url); speakWithBrowserTts(); };
              el.play().catch(() => { URL.revokeObjectURL(url); speakWithBrowserTts(); });
            });
          return;
        }

        const url = URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/wav' }));
        const el = activeAudioElRef.current || new Audio();
        activeAudioElRef.current = el;
        el.src = url;
        el.onended = () => {
          URL.revokeObjectURL(url);
          finishSpeaking();
        };
        el.onerror = () => {
          URL.revokeObjectURL(url);
          speakWithBrowserTts();
        };
        el.play().catch(() => {
          URL.revokeObjectURL(url);
          speakWithBrowserTts();
        });
        return;
      } catch {}
    }

    speakWithBrowserTts();
  }

  sendCallTurnRef.current = (payload: Record<string, unknown>) => {
    sendCtrl('call.turn', payload);
  };

  async function startCall(moveFromPc = false) {
    try {
      // Unlock playback AudioContext & HTMLAudioElement synchronously inside user gesture
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const pCtx = playbackCtxRef.current || new AudioCtx();
        playbackCtxRef.current = pCtx;
        if (pCtx.state === 'suspended') pCtx.resume().catch(() => {});
        try {
          const silent = pCtx.createBuffer(1, 1, 22050);
          const s = pCtx.createBufferSource();
          s.buffer = silent;
          s.connect(pCtx.destination);
          s.start(0);
        } catch {}
      }
      if (!activeAudioElRef.current) activeAudioElRef.current = new Audio();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'audio' || !s.track);
      if (sender && stream.getAudioTracks()[0]) await sender.replaceTrack(stream.getAudioTracks()[0]);
      inCallRef.current = true;
      mutedRef.current = false;
      setCallSeconds(0);
      setMuted(false);
      setCallState('connecting');
      setInCall(true);
      setCaption('');
      startCallVoicePipeline(stream);
      sendCtrl('call.start', { moveFromPc });
    } catch {
      setStatusError('Microphone access is blocked. Allow it in your browser settings and try again.');
    }
  }

  function endCall() {
    stopCallPip();
    stopCallVoicePipeline();
    sendCtrl('call.end');
    setInCall(false);
    setCallState('idle');
    setAudioLevel(0);
  }

  function toggleCallMute() {
    const next = !mutedStateRef.current;
    mutedRef.current = next;
    micStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
    if (next) {
      try { speechRecRef.current?.abort?.(); } catch {}
    } else if (!aiSpeakingRef.current) {
      startSpeechRecognitionLoop(() => {});
    }
    setMuted(next);
    setCallPipMuted(next);
    sendCtrl('call.mute', { muted: next });
    setCallState(next ? 'muted' : 'live');
  }

  async function handleMinimizePip() {
    await startCallPip({
      getFrame: () => ({
        name: charNameRef.current,
        state: confirmReqRef.current
          ? 'asking'
          : mutedStateRef.current
            ? 'muted'
            : callStateRef.current === 'connecting'
              ? 'linking'
              : callStateRef.current === 'thinking'
                ? 'thinking'
                : callStateRef.current === 'speaking'
                  ? 'speaking'
                  : 'listening',
        elapsedSeconds: callSecondsRef.current,
        muted: mutedStateRef.current,
        audioLevel: audioLevelRef.current,
      }),
      onToggleMute: toggleCallMute,
      onHangup: endCall,
    });
  }

  async function uploadFileToPc(
    file: File,
    isCamera = false,
    onProgress?: (pct: number) => void
  ): Promise<{ base64?: string; mime: string; name: string }> {
    if (file.size === 0) throw new Error(`"${file.name}" is empty.`);
    if (file.size > MAX_FILE_BYTES) throw new Error(`"${file.name}" exceeds 50 MB limit.`);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (BLOCKED_EXTS.has(ext)) {
      throw new Error(`"${file.name}" cannot be sent — programs and scripts are not allowed.`);
    }
    onProgress?.(15);
    const prepared = isCamera ? await prepareCameraPhoto(file) : { blob: file, name: file.name, mime: file.type || 'application/octet-stream' };
    onProgress?.(35);
    const buf = await prepared.blob.arrayBuffer();
    const sha = await sha256Hex(buf);
    const transferId = crypto.randomUUID();
    sendCtrl('file.offer', { transferId, name: prepared.name, size: buf.byteLength, mime: prepared.mime, sha256: sha });
    if (filesRef.current?.readyState === 'open') {
      const ctrl = new AbortController();
      await sendFileInChunks(filesRef.current, transferId, buf, (pct) => onProgress?.(35 + Math.round(pct * 0.6)), ctrl.signal);
      sendCtrl('file.complete', { transferId, sha256: sha });
    } else if (wsRef.current?.readyState === WebSocket.OPEN) {
      const bytes = new Uint8Array(buf);
      const chunkBytes = 16 * 1024;
      let seq = 0;
      for (let off = 0; off < bytes.length; off += chunkBytes) {
        const slice = bytes.subarray(off, Math.min(bytes.length, off + chunkBytes));
        let bin = '';
        for (let j = 0; j < slice.length; j++) bin += String.fromCharCode(slice[j]);
        wsRef.current.send(JSON.stringify({ type: 'relay.file_chunk', transferId, seq: seq++, data: btoa(bin) }));
        onProgress?.(35 + Math.round(((off + slice.length) / bytes.length) * 60));
      }
      sendCtrl('file.complete', { transferId, sha256: sha });
    }
    onProgress?.(98);
    let base64: string | undefined;
    if (prepared.mime.startsWith('image/') && buf.byteLength <= 4 * 1024 * 1024) {
      base64 = await blobToBase64(prepared.blob);
    }
    onProgress?.(100);
    return { base64, mime: prepared.mime, name: prepared.name };
  }

  function pushItem(item: NoteItem) {
    setItems((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      const next = exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
      const clean = next.filter((i) => !i.deleted_at);
      idbSet('notes_cache', clean).catch(() => {});
      return clean;
    });
    sendCtrl('sync.push', { items: [item] });
  }

  function deleteItemWithUndo(item: NoteItem) {
    const tombstone: NoteItem = { ...item, deleted_at: Date.now(), updated_at: Date.now() };
    pushItem(tombstone);
    showUndo(`Deleted "${item.title || 'item'}"`, () => {
      pushItem({ ...item, deleted_at: null, updated_at: Date.now() });
    });
  }

  function toggleTodoWithUndo(todo: NoteItem) {
    const nextDone = !todo.done;
    pushItem({ ...todo, done: nextDone, updated_at: Date.now() });
    if (nextDone) {
      showUndo(`Completed "${todo.title}"`, () => {
        pushItem({ ...todo, done: false, updated_at: Date.now() });
      });
    }
  }

  async function handleAddAttachments(files: FileList, kind: 'image' | 'document') {
    const remainingSlots = Math.max(0, 6 - pendingAttachments.length);
    if (remainingSlots === 0) {
      setStatusError('You can send up to 6 photos or files at a time.');
      return;
    }
    const list = Array.from(files);
    if (list.length > remainingSlots) {
      setStatusError('Only 6 photos or files at a time — the rest were skipped.');
    }
    const added: PendingAttachment[] = [];
    for (const file of list.slice(0, remainingSlots)) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (file.size === 0) {
        added.push({
          id: crypto.randomUUID(),
          file,
          name: file.name,
          kind,
          mime: file.type || 'application/octet-stream',
          state: 'failed',
          progress: 0,
          error: 'Empty file',
        });
        continue;
      }
      if (BLOCKED_EXTS.has(ext)) {
        setStatusError(`"${file.name}" cannot be sent — programs and scripts are not allowed.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setStatusError(`"${file.name}" exceeds 50 MB limit.`);
        continue;
      }
      added.push({
        id: crypto.randomUUID(),
        file,
        name: file.name,
        kind: file.type.startsWith('image/') || kind === 'image' ? 'image' : 'document',
        mime: file.type || 'application/octet-stream',
        preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
        state: 'ready',
        progress: 0,
      });
    }
    setPendingAttachments((prev) => [...prev, ...added].slice(0, 6));
  }

  async function retryAttachment(id: string) {
    const att = pendingAttachments.find((a) => a.id === id);
    if (!att) return;
    setPendingAttachments((prev) => prev.map((x) => (x.id === id ? { ...x, state: 'ready', progress: 0, error: undefined } : x)));
  }

  async function handleSendChat(txt: string, files: PendingAttachment[]) {
    const uploadedAttachments: Array<{ mime: string; base64?: string; name: string }> = [];
    let anyFailed = false;
    for (const att of files) {
      setPendingAttachments((prev) =>
        prev.map((x) => (x.id === att.id ? { ...x, state: 'uploading', progress: 10, error: undefined } : x))
      );
      try {
        const res = await uploadFileToPc(att.file, att.kind === 'image', (pct) => {
          setPendingAttachments((prev) => prev.map((x) => (x.id === att.id ? { ...x, state: 'uploading', progress: pct } : x)));
        });
        uploadedAttachments.push(res);
      } catch (e) {
        anyFailed = true;
        const msg = e instanceof Error ? e.message : 'File send failed';
        setStatusError(msg);
        setPendingAttachments((prev) =>
          prev.map((x) => (x.id === att.id ? { ...x, state: 'failed', progress: 0, error: msg } : x))
        );
      }
    }
    setPendingAttachments((prev) => prev.filter((x) => x.state === 'failed'));
    if (anyFailed && !txt && uploadedAttachments.length === 0) return;

    const displayText = txt || (uploadedAttachments.length ? `Sent ${uploadedAttachments.map((a) => a.name).join(', ')}` : '');
    setMessages((prev) => {
      const next = [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'user' as const,
          text: displayText,
          attachmentNames: uploadedAttachments.map((a) => a.name),
          ts: Date.now(),
        },
      ];
      idbSet('last_chat', next).catch(() => {});
      return next;
    });

    const ok = sendCtrl('chat.send', {
      text: displayText,
      attachments: uploadedAttachments.filter((a) => a.base64).map((a) => ({ mime: a.mime, base64: a.base64 })),
    });
    if (!ok) setStatusError('Your PC is offline. Open ARIAL on your PC first.');
  }

  function saveRoutine(r: RoutineItem) {
    setRoutines((prev) => {
      const exists = prev.some((x) => x.id === r.id);
      const next = exists ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev];
      idbSet('routines_cache', next).catch(() => {});
      return next;
    });
    sendCtrl('automations.save', { item: r });
  }

  function deleteRoutine(id: string) {
    setRoutines((prev) => {
      const next = prev.filter((x) => x.id !== id);
      idbSet('routines_cache', next).catch(() => {});
      return next;
    });
    sendCtrl('automations.delete', { id });
  }

  const callLabel =
    !pcOnline
      ? linkStatus === 'connecting'
        ? 'Connecting…'
        : 'PC offline'
      : charName.length <= 16
        ? `Call ${charName}`
        : 'Call';

  const statusLine = !pairedPc
    ? { dot: 'bg-j-cyan', text: 'Pair with your PC', hint: 'Open Settings → ARIAL Remote on your PC.' }
    : linkStatus === 'ready'
      ? { dot: 'bg-j-green', text: `${pairedPc.pcName} · Online`, hint: null }
      : linkStatus === 'connecting'
        ? { dot: 'bg-j-amber animate-pulse', text: 'Looking for your PC…', hint: null }
        : { dot: 'bg-white/30', text: 'Your PC is offline', hint: 'Open ARIAL on your PC, then call.' };

  const cleanPcName = pairedPc?.pcName || 'Windows PC';

  return (
    <>
      <div className="relative flex min-h-full w-full flex-col bg-[#05090c] px-5 pb-safe pt-safe">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(0,229,255,0.06),transparent_60%)]"
        />

        {/* Top bar */}
        <header className="relative z-10 flex h-14 shrink-0 items-center justify-between">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Menu"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-white/75 transition-colors active:bg-white/[0.08]"
          >
            <MenuIcon className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-2">
            {installPrompt && !isInstalled && (
              <button
                type="button"
                onClick={async () => {
                  await installPrompt.prompt();
                  await installPrompt.userChoice;
                }}
                className="flex h-8 items-center rounded-full bg-j-cyan/15 px-3 text-[12px] font-semibold text-j-cyan ring-1 ring-j-cyan/30"
              >
                Install App
              </button>
            )}
            <button
              type="button"
              onClick={() => setPage('notifications')}
              aria-label="Notifications"
              className="relative flex h-11 w-11 items-center justify-center rounded-full text-white/75 transition-colors active:bg-white/[0.08]"
            >
              <BellIcon className="h-5 w-5" />
              {unreadNotifs > 0 && (
                <span className="np-badge-count absolute -right-0.5 top-1">
                  {unreadNotifs > 9 ? '9+' : unreadNotifs}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsSection('all');
                setSettingsOpen(true);
              }}
              aria-label="Settings"
              className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-white/75 transition-colors active:bg-white/[0.08]"
            >
              <SettingsIcon className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="relative z-10 mx-auto flex min-h-[calc(100dvh-60px)] w-full max-w-md flex-1 flex-col justify-between pb-5">
          {/* Hero: Centered Heading + pC status + Circuit-Node Diagram */}
          <section className="flex flex-1 flex-col items-center justify-evenly gap-3 py-3 text-center">
            <div className="flex flex-col items-center">
              <h1
                className={`font-display text-[32px] font-semibold uppercase leading-none tracking-[0.14em] ${
                  pcOnline ? 'text-white' : 'text-white/60'
                }`}
              >
                {charName}
              </h1>

              <div className="mt-2.5 flex flex-col items-center" role="status">
                <p className="flex items-center gap-2 text-[13.5px] font-medium text-white/65">
                  <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${statusLine.dot}`} />
                  <span className="max-w-[17rem] truncate">{statusLine.text}</span>
                </p>
                {statusLine.hint && <p className="mt-1 text-[13px] leading-snug text-white/45">{statusLine.hint}</p>}
              </div>
            </div>

            <CircuitHero
              connected={pcOnline}
              connecting={linkStatus === 'connecting'}
              audioLevel={audioLevel}
              hologramSrc={pairedPc && pcOnline ? hologramSrc : ''}
              avatarEnabled={avatarOn}
              onCall={pcOnline ? () => startCall(false) : null}
              callLabel={callLabel}
              onOpenSection={(sec) => {
                if (sec === 'memory') {
                  setMemoryOpen(true);
                  return;
                }
                setSettingsSection(sec === 'character' ? 'character' : 'all');
                setSettingsOpen(true);
              }}
            />

            {statusError && (
              <div className="w-full rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-[12.5px] text-amber-200">
                {statusError}
              </div>
            )}
          </section>

          {!pairedPc ? (
            <section className="flex shrink-0 flex-col gap-2.5 pb-2">
              <input
                value={pairInput}
                onChange={(e) => setPairInput(e.target.value)}
                placeholder="Paste pairing link from your PC…"
                className="h-12 w-full rounded-full border border-white/15 bg-white/[0.06] px-5 text-[14px] text-white placeholder:text-white/35 focus:border-j-cyan/45 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => submitPairingFromUrl(pairInput)}
                className="btn-ice h-[54px] w-full text-[16px]"
              >
                Connect Phone
              </button>
              {sasCode && (
                <div className="glass-panel mt-1 border-j-cyan/40 p-4 text-center">
                  <div className="micro-label">Confirm this 6-digit code on your PC</div>
                  <div className="mt-1.5 font-mono text-[28px] font-bold tracking-[0.25em] text-j-cyan">{sasCode}</div>
                </div>
              )}
            </section>
          ) : (
            <>
              {/* Signature Call + Message CTA Row */}
              <div className="flex shrink-0 gap-2.5">
                <button
                  type="button"
                  onClick={() => startCall(false)}
                  disabled={!pcOnline}
                  className="btn-ice h-[56px] min-w-0 flex-[1.5] px-4 text-[16px]"
                >
                  {pcOnline && <PhoneIcon className="h-[18px] w-[18px] shrink-0" strokeWidth={2.3} />}
                  <span className="truncate">{callLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPage('chat')}
                  aria-label={`Message ${charName}`}
                  className="flex h-[56px] min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-white/[0.07] px-4 text-[16px] font-semibold text-white ring-1 ring-inset ring-white/[0.11] transition-transform duration-150 active:scale-[0.98]"
                >
                  <MessageSquareIcon className="h-[18px] w-[18px] shrink-0" strokeWidth={2.3} />
                  <span className="truncate">Message</span>
                </button>
              </div>

              {pcBusyPrompt && (
                <button
                  type="button"
                  onClick={() => {
                    setPcBusyPrompt(false);
                    startCall(true);
                  }}
                  className="mt-2.5 flex h-11 w-full items-center justify-center rounded-full border border-j-cyan/30 bg-j-cyan/10 text-[13.5px] font-medium text-j-cyan"
                >
                  Move active call from PC to phone
                </button>
              )}

              {/* Exact 2-Column Bento Cards (UT To-do List & uC Notes) */}
              <div className="mt-4 grid shrink-0 grid-cols-2 gap-2.5">
                <div
                  onClick={() => setPage('tasks')}
                  className="glass-panel flex min-h-[clamp(136px,20dvh,220px)] cursor-pointer flex-col p-4 transition-colors active:bg-white/[0.07]"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="micro-label">To-do List</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 overflow-hidden">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-[22px] font-semibold leading-none text-white">
                          {totalToday === 0 ? '0' : openTodos.length}
                        </span>
                        <span className="text-[12px] text-white/45">left</span>
                      </div>
                      <ChevronRightIcon size={15} className="text-white/30" />
                    </div>
                    <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-j-cyan transition-all duration-500"
                        style={{ width: `${todoProgressPct}%` }}
                      />
                    </div>
                    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
                      {totalToday > 0 && openTodos.length === 0 ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
                          <CheckCircle2Icon size={18} className="text-j-cyan" />
                          <span className="text-[13px] font-medium text-white/70">All done today</span>
                        </div>
                      ) : openTodos.length > 0 ? (
                        <>
                          {openTodos.slice(0, 3).map((t) => {
                            const late = t.due_at !== null && startOfDay(new Date(t.due_at)) < todayStart;
                            return (
                              <div key={t.id} className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleTodoWithUndo(t);
                                  }}
                                  aria-label="Mark as done"
                                  className="-m-1.5 shrink-0 p-1.5"
                                >
                                  <span className="flex h-[17px] w-[17px] items-center justify-center rounded-full border-[1.5px] border-white/30">
                                    <CheckIcon size={9} strokeWidth={3.5} className="text-transparent" />
                                  </span>
                                </button>
                                <span className="min-w-0 flex-1 truncate text-[13px] leading-snug text-white/80">
                                  {t.title}
                                </span>
                                {late && <span className="shrink-0 text-[11px] font-semibold text-red-400">Late</span>}
                              </div>
                            );
                          })}
                          {openTodos.length > 3 && (
                            <span className="pt-0.5 text-[12px] font-medium text-white/40">+{openTodos.length - 3} more</span>
                          )}
                        </>
                      ) : (
                        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
                          <span className="text-[13px] font-medium text-white/50">Nothing for today</span>
                          <span className="text-[12px] text-white/35">Tap to add a to-do</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div
                  onClick={() => setPage('notes')}
                  className="glass-panel flex min-h-[clamp(136px,20dvh,220px)] cursor-pointer flex-col p-4 transition-colors active:bg-white/[0.07]"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="micro-label">Notes</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 overflow-hidden">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-[22px] font-semibold leading-none text-white">{notes.length}</span>
                        <span className="hidden text-[12px] text-white/45 min-[380px]:inline">
                          {notes.length === 1 ? 'note' : 'notes'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingNote({
                            id: crypto.randomUUID(),
                            kind: 'note',
                            title: '',
                            body: '',
                            due_at: null,
                            done: false,
                            updated_at: Date.now(),
                            deleted_at: null,
                            rev: 0,
                            origin_device: pairedPc.deviceId,
                          });
                          setPage('note-editor');
                        }}
                        aria-label="New note"
                        className="-my-1 flex h-8 shrink-0 items-center gap-1 rounded-full bg-j-cyan/10 pl-2.5 pr-3 text-[12px] font-semibold leading-none text-j-cyan transition-colors active:bg-j-cyan/20"
                      >
                        <PlusIcon size={13} strokeWidth={2.6} />
                        New
                      </button>
                    </div>
                    <div className="h-[3px] w-full rounded-full bg-white/[0.05]" />
                    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
                      {notes.slice(0, 3).map((n) => (
                        <div key={n.id} className="flex items-center gap-2">
                          {n.pinned ? (
                            <PinIcon size={11} className="shrink-0 text-white/55" />
                          ) : (
                            <span className="h-1 w-1 shrink-0 rounded-full bg-white/25" />
                          )}
                          <span className="min-w-0 flex-1 truncate text-[13px] leading-snug text-white/80">
                            {noteTitle(n)}
                          </span>
                          <span className="shrink-0 text-[11px] text-white/35">{fmtRelTime(n.updated_at)}</span>
                        </div>
                      ))}
                      {notes.length === 0 && (
                        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
                          <span className="text-[13px] font-medium text-white/50">Your notebook</span>
                          <span className="text-[12px] text-white/35">Tap New to write an idea</span>
                        </div>
                      )}
                      {notes.length > 3 && (
                        <span className="flex items-center gap-0.5 pt-0.5 text-[12px] font-medium text-white/40">
                          +{notes.length - 3} more
                          <ChevronRightIcon size={12} />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Subpages */}
      {page === 'chat' && (
        <ChatPage
          charName={charName}
          pcOnline={pcOnline}
          toolStatus={toolStatus}
          askingReason={confirmReq ? `${confirmReq.action}: ${confirmReq.target}` : null}
          messages={messages}
          historyItems={historyItems}
          pendingAttachments={pendingAttachments}
          onBack={() => setPage('home')}
          onStartCall={() => startCall(false)}
          onNewChat={() => {
            setMessages([]);
            sendCtrl('history.new');
          }}
          onLoadHistory={(id) => sendCtrl('history.get', { conversationId: id })}
          onSendMessage={handleSendChat}
          onStopGenerating={() => sendCtrl('chat.stop', {})}
          onAddAttachments={handleAddAttachments}
          onRemoveAttachment={(id) => setPendingAttachments((p) => p.filter((x) => x.id !== id))}
          onRetryAttachment={retryAttachment}
        />
      )}

      {page === 'tasks' && (
        <TasksPage
          todos={todos}
          deviceId={pairedPc?.deviceId || 'local'}
          onBack={() => setPage('home')}
          onSaveTodo={pushItem}
          onToggleTodo={toggleTodoWithUndo}
          onDeleteTodo={deleteItemWithUndo}
        />
      )}

      {page === 'notes' && (
        <NotesPage
          notes={notes}
          offline={!pcOnline || isOffline}
          onBack={() => setPage('home')}
          onNewNote={() => {
            setEditingNote({
              id: crypto.randomUUID(),
              kind: 'note',
              title: '',
              body: '',
              due_at: null,
              done: false,
              updated_at: Date.now(),
              deleted_at: null,
              rev: 0,
              origin_device: pairedPc?.deviceId || 'local',
            });
            setPage('note-editor');
          }}
          onOpenNote={(n) => {
            setEditingNote(n);
            setPage('note-editor');
          }}
        />
      )}

      {page === 'note-editor' && editingNote && (
        <NoteEditorPage
          note={editingNote}
          onBack={() => setPage('notes')}
          onSave={(updated) => {
            setEditingNote(updated);
            pushItem(updated);
          }}
          onDelete={deleteItemWithUndo}
        />
      )}

      {page === 'routines' && (
        <AutomationsPage
          routines={routines}
          pairedPc={pairedPc}
          onBack={() => setPage('home')}
          onSaveRoutine={saveRoutine}
          onDeleteRoutine={deleteRoutine}
          onRunRoutine={(r) => sendCtrl('automations.run', { id: r.id })}
        />
      )}

      {page === 'notifications' && (
        <NotificationsPage
          items={notifications}
          unreadCount={unreadNotifs}
          loading={notifsLoading}
          error={notifsError}
          offline={isOffline}
          paired={Boolean(pairedPc)}
          onBack={() => setPage('home')}
          onRefresh={() => loadNotifications(pairedPc)}
          onMarkAllRead={async () => {
            if (!pairedPc) return;
            setNotifications((prev) => prev.map((x) => (x.readAt ? x : { ...x, readAt: Date.now() })));
            setUnreadNotifs(0);
            await markNotificationsRead(pairedPc).catch(() => {});
          }}
          onOpenNotification={async (item) => {
            if (pairedPc && !item.readAt) {
              setNotifications((prev) =>
                prev.map((x) => (x.eventId === item.eventId ? { ...x, readAt: Date.now() } : x))
              );
              setUnreadNotifs((c) => Math.max(0, c - 1));
              markNotificationsRead(pairedPc, [item.eventId]).catch(() => {});
            }
            const parsed = parseNotificationRoute(item.route, 'home');
            setPage(parsed.page);
          }}
          onOpenSettings={() => {
            setSettingsSection('all');
            setSettingsOpen(true);
          }}
        />
      )}

      {/* Call Screen Overlay */}
      <CallOverlay
        open={inCall}
        charName={charName}
        pcOnline={pcOnline}
        callState={callState}
        muted={muted}
        audioRoute={audioRoute}
        audioLevel={audioLevel}
        caption={caption}
        callSeconds={callSeconds}
        hologramSrc={hologramSrc}
        avatarEnabled={avatarOn}
        canMinimize={canUseCallPip()}
        pipActive={pipActive}
        askingReason={confirmReq ? `${confirmReq.action}: ${confirmReq.target}` : null}
        onMinimizePip={handleMinimizePip}
        onToggleMute={toggleCallMute}
        onSelectAudioRoute={setAudioRoute}
        onEndCall={endCall}
        onCallAgain={() => startCall(false)}
        onSendPhoto={async (file, noteText) => {
          setCallState('thinking');
          setCaption('Looking at your photo…');
          const uploaded = await uploadFileToPc(file, true);
          sendCtrl('call.turn', {
            text: noteText.trim() || 'What am I showing you in this photo?',
            attachments: uploaded.base64 ? [{ mime: uploaded.mime, base64: uploaded.base64 }] : [],
          });
        }}
      />

      {/* Sidebar & Sheets */}
      <Sidebar
        open={sidebarOpen}
        page={page}
        pcName={cleanPcName}
        pcOnline={pcOnline}
        unreadNotifications={unreadNotifs}
        installPrompt={installPrompt}
        isInstalled={isInstalled}
        onClose={() => setSidebarOpen(false)}
        onNavigate={setPage}
        onOpenSettings={() => {
          setSettingsSection('all');
          setSettingsOpen(true);
        }}
        onOpenHowCallsWork={() => setHowCallsOpen(true)}
        onInstallApp={async () => {
          if (installPrompt) {
            await installPrompt.prompt();
            await installPrompt.userChoice;
          }
        }}
      />

      <MemorySheet
        open={memoryOpen}
        charName={charName}
        canCall={pcOnline && !inCall}
        onCall={() => {
          setMemoryOpen(false);
          startCall(false);
        }}
        onClose={() => setMemoryOpen(false)}
      />

      <SettingsDialog
        open={settingsOpen}
        section={settingsSection}
        pcName={cleanPcName}
        pcOnline={pcOnline}
        paired={Boolean(pairedPc)}
        pairedPc={pairedPc}
        characters={characters}
        activeCharId={activeCharId}
        look={look}
        avatarOn={avatarOn}
        notifStatus={notifStatus}
        swUpdateReady={swUpdateReady}
        onApplySwUpdate={applySwUpdate}
        onCheckSwUpdate={checkSwUpdate}
        onSelectChar={(id) => {
          setActiveCharId(id);
          idbSet('char_cache', { characters, activeCharId: id, look }).catch(() => {});
          sendCtrl('character.set', { characterId: id });
        }}
        onSetLook={(lk) => {
          setLook(lk);
          idbSet('char_cache', { characters, activeCharId, look: lk }).catch(() => {});
          sendCtrl('character.set', { characterId: activeCharId, look: lk });
        }}
        onToggleAvatar={() => {
          const next = !avatarOn;
          setAvatarOn(next);
          sendCtrl('avatar.set', { enabled: next });
        }}
        onRequestNotifications={async () => {
          if (typeof Notification !== 'undefined') setNotifStatus(await Notification.requestPermission());
        }}
        onOpenNotifications={() => {
          setSettingsOpen(false);
          setPage('notifications');
        }}
        onSubscriptionChanged={() => {
          if (pairedPc) loadNotifications(pairedPc);
        }}
        onReplayWelcome={() => setWelcomeOpen(true)}
        onUnpair={async () => {
          await disablePushNotifications(pairedPc).catch(() => {});
          disconnectRelay();
          await idbClearAll();
          setNotifications([]);
          setUnreadNotifs(0);
          resetUiState();
        }}
        onClose={() => setSettingsOpen(false)}
      />

      <HowCallsWorkSheet open={howCallsOpen} charName={charName} onClose={() => setHowCallsOpen(false)} />

      <ConfirmActionModal
        req={confirmReq}
        onRespond={(approved) => {
          if (confirmReq) sendCtrl('confirm.response', { confirmId: confirmReq.confirmId, approved });
          setConfirmReq(null);
        }}
      />

      <UndoToast
        undo={undoToast}
        onRun={() => {
          undoToast?.undo();
          setUndoToast(null);
        }}
        onDismiss={() => setUndoToast(null)}
      />

      <ReachPromptBanner
        open={reachPromptOpen}
        charName={charName}
        busy={reachPromptBusy}
        error={reachPromptErr}
        onEnable={async () => {
          if (!pairedPc) return;
          setReachPromptBusy(true);
          setReachPromptErr(null);
          try {
            const res = await enablePushNotifications(pairedPc);
            setNotifStatus(res.permission);
            if (res.ok || res.permission === 'denied') {
              try { window.localStorage.setItem(REACH_ASKED_KEY, '1'); } catch {}
              setReachPromptOpen(false);
              if (res.ok) loadNotifications(pairedPc);
            } else if (res.error) {
              setReachPromptErr(res.error);
            }
          } catch (e) {
            setReachPromptErr(e instanceof Error ? e.message : 'Could not enable notifications.');
          } finally {
            setReachPromptBusy(false);
          }
        }}
        onDismiss={() => {
          try { window.localStorage.setItem(REACH_ASKED_KEY, '1'); } catch {}
          setReachPromptOpen(false);
        }}
      />

      <ReachIncomingSheet
        data={reachIncoming}
        charName={charName}
        pcOnline={pcOnline}
        onCall={() => {
          setReachIncoming(null);
          if (pcOnline) startCall(false);
        }}
        onOpenNotifications={() => {
          setReachIncoming(null);
          setPage('notifications');
        }}
        onDismiss={() => setReachIncoming(null)}
      />

      <UpdateModal
        open={swUpdateReady && !swDismissed && !inCall && !reachIncoming}
        updating={swUpdating}
        onUpdate={applySwUpdate}
        onLater={() => setSwDismissed(true)}
      />

      <WelcomeOverlay
        open={welcomeOpen}
        charName={charName}
        pcOnline={pcOnline}
        hologramSrc={hologramSrc}
        avatarEnabled={avatarOn}
        onComplete={(action) => {
          try { window.localStorage.setItem('arial-remote-welcome:v1', '1'); } catch {}
          setWelcomeOpen(false);
          if (action === 'call' && pcOnline) startCall(false);
        }}
      />
    </>
  );
}
