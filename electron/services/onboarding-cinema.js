'use strict';

// ═══════════════════════════════════════════════════════════════
//  Onboarding Cinema — Frameless transparent BrowserWindow overlay + CinemaControl
// ═══════════════════════════════════════════════════════════════

const path = require('path');
const { createCinemaControl } = require('./cinema-control');

const CINEMA_CHARACTERS = new Set(['female_girlfriend', 'male_jarvis', 'female_assistant', 'male_assistant']);

function safeNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

function windowTargets(rawWindows, display, screenImpl) {
  if (!Array.isArray(rawWindows) || !display || !display.bounds) return [];
  const bounds = display.bounds;
  const targets = [];
  for (const w of rawWindows) {
    if (!w || !/^\d{1,20}$/.test(String(w.id || ''))) continue;
    const rawRect = {
      x: safeNum(w.x),
      y: safeNum(w.y),
      width: Math.max(1, safeNum(w.w ?? w.width, 100)),
      height: Math.max(1, safeNum(w.h ?? w.height, 80)),
    };
    const dip = screenImpl && typeof screenImpl.screenToDipRect === 'function'
      ? screenImpl.screenToDipRect(null, rawRect)
      : rawRect;
    const relX = dip.x - bounds.x;
    const relY = dip.y - bounds.y;
    targets.push({
      id: String(w.id),
      x: relX,
      y: relY,
      width: dip.width,
      height: dip.height,
    });
  }
  return targets;
}

function createOnboardingCinema({
  getMainWindow,
  userDataDir = '',
  loadPage = null,
  preloadPath = null,
  BrowserWindowImpl = null,
  screenImpl = null,
  globalShortcutImpl = null,
  logger = console,
} = {}) {
  const cinema = createCinemaControl({ getMainWindow, userDataDir });
  let overlayWin = null;
  let escapeRegistered = false;

  function resolveElectron() {
    try {
      const el = require('electron');
      return {
        BrowserWindow: BrowserWindowImpl || el.BrowserWindow,
        screen: screenImpl || el.screen,
        globalShortcut: globalShortcutImpl || el.globalShortcut,
      };
    } catch {
      return {
        BrowserWindow: BrowserWindowImpl,
        screen: screenImpl,
        globalShortcut: globalShortcutImpl,
      };
    }
  }

  function unmount() {
    const { globalShortcut } = resolveElectron();
    if (escapeRegistered && globalShortcut) {
      try { globalShortcut.unregister('Escape'); } catch {}
      escapeRegistered = false;
    }
    if (overlayWin && !overlayWin.isDestroyed?.()) {
      try { overlayWin.destroy(); } catch {}
    }
    overlayWin = null;
    if (cinema.control?.child || cinema.control?.armed) {
      try { void cinema.restore(); } catch {}
    }
    return { ok: true };
  }

  async function mount({ mode = 'cinema', character = 'female_assistant', url = '' } = {}) {
    const { BrowserWindow, screen, globalShortcut } = resolveElectron();
    if (!BrowserWindow || !screen) {
      return { ok: false, error: 'unsupported' };
    }
    const mainWin = typeof getMainWindow === 'function' ? getMainWindow() : null;
    const display = mainWin && !mainWin.isDestroyed?.() && typeof mainWin.getBounds === 'function'
      ? screen.getDisplayMatching(mainWin.getBounds())
      : screen.getPrimaryDisplay();

    if (overlayWin && !overlayWin.isDestroyed?.()) {
      try { overlayWin.setBounds(display.bounds); } catch {}
      return { ok: true, window: overlayWin, reused: true };
    }

    const ch = CINEMA_CHARACTERS.has(character) ? character : 'female_assistant';
    try {
      overlayWin = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        hasShadow: false,
        focusable: true,
        show: false,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          autoplayPolicy: 'no-user-gesture-required',
          backgroundThrottling: false,
          ...(preloadPath ? { preload: preloadPath } : {}),
        },
      });
      overlayWin.setAlwaysOnTop?.(true, 'screen-saver');
      overlayWin.webContents?.setWindowOpenHandler?.(() => ({ action: 'deny' }));
      overlayWin.webContents?.on?.('will-navigate', (ev) => ev.preventDefault());
      overlayWin.webContents?.on?.('render-process-gone', (_ev, details) => {
        logger.warn?.('[Cinema] overlay gone:', details?.reason || 'unknown');
        unmount();
      });

      if (globalShortcut && typeof globalShortcut.register === 'function') {
        try {
          escapeRegistered = globalShortcut.register('Escape', () => unmount());
        } catch {}
      }

      if (typeof loadPage === 'function') {
        await loadPage(overlayWin, `?mode=${encodeURIComponent(mode)}&c=${encodeURIComponent(ch)}`);
      } else if (url) {
        await overlayWin.loadURL(url);
      }

      return { ok: true, window: overlayWin, bounds: display.bounds };
    } catch (err) {
      logger.warn?.('[Cinema] overlay window nahi bani:', err?.message || err);
      unmount();
      return { ok: false, error: err?.message || 'mount_failed' };
    }
  }

  return {
    ...cinema,
    startOnboardingSequence: (opts = {}) => cinema.start({ ...opts, scene: opts.scene || 'onboarding' }),
    mount,
    unmount,
    getOverlayWindow: () => overlayWin,
    windowTargets,
    CINEMA_CHARACTERS,
  };
}

module.exports = {
  createOnboardingCinema,
  windowTargets,
  CINEMA_CHARACTERS,
};
