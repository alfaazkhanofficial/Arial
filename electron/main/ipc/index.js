let _gestureControl = null;
let _desktopPresence = null;
let _pushToTalk = null;
const { registerSkillsHandlers } = require('./skills-handlers');
const { registerSystemHandlers } = require('./system-handlers');
const { registerAuthHandlers } = require('./auth-handlers');
const { registerWhatsAppHandlers } = require('./whatsapp-handlers');
const { registerComputerHandlers } = require('./computer-handlers');
const { registerAwarenessHandlers } = require('./awareness-handlers');
const { registerMemoryHandlers } = require('./memory-handlers');
const { registerFaceLockHandlers } = require('./facelock-handlers');
const { registerOnboardingHandlers } = require('./onboarding-handlers');
const { registerVoiceBetaHandlers } = require('./voice-beta-handlers');
const { registerFileMemoryHandlers } = require('./file-memory-handlers');
const { registerWorldFeedHandlers } = require('./world-feed-handlers');
const { registerWeatherHandlers } = require('./weather-handlers');
const { registerTutorialHandlers } = require('./tutorial-handlers');
const { registerDesktopHandlers } = require('./desktop-handlers');
const { registerRemoteHandlers } = require('./remote-handlers');
const { registerV3128Handlers } = require('./v3128-handlers');

// Shared state for cross-module access (set by main.js after window creation)
let _mainWindow = null;
let _computerManager = null;
let _awarenessManager = null;
let _memoryService = null;
let _faceLockManager = null;
let _voiceBetaManager = null;
let _fileMemoryService = null;
let _subAgentManager = null;
let _remoteServer = null;
let _remoteCoordinator = null;

function registerDomainHandlers({ getMediaDir } = {}) {
  registerAuthHandlers();
  registerSystemHandlers({ getMainWindow });
  registerSkillsHandlers();
  registerWhatsAppHandlers();
  // Computer use (Agent S3 sidecar). Managers getter se aate hain, seedhi value
  // se nahi: ye handlers window banne se PEHLE register hote hain, aur managers
  // us waqt mojood hi nahi hote — main.js unhe baad mein set karta hai.
  registerComputerHandlers({
    getComputerManager: () => _computerManager,
  });
  // Awareness (Proactive Presence ki aankhein). Getter, same reason as above.
  registerAwarenessHandlers({
    getAwarenessManager: () => _awarenessManager,
  });
  // Memory Core (Stonic ki apni yaadash). Getter, same reason as above.
  registerMemoryHandlers({
    getMemoryService: () => _memoryService,
  });
  // Face Lock (Settings → Profile ka taala). Getter, same reason as above.
  registerFaceLockHandlers({
    getFaceLockManager: () => _faceLockManager,
  });
  // Onboarding ka system scan (is machine ke asli haqaiq, sirf screen ke liye).
  registerOnboardingHandlers();
  // Stonic Voice (Beta): doosra, alag voice assistant — user ki apni API keys par.
  // Getter, same reason as above.
  registerVoiceBetaHandlers({
    getVoiceBetaManager: () => _voiceBetaManager,
  });
  // Nayi yaadash — ek folder (%APPDATA%\Stonic AI\Memory). Getter, same reason as above.
  registerFileMemoryHandlers({
    getFileMemoryService: () => _fileMemoryService,
  });
  // World Feed: apni khabrein (khule zariye se), main process mein cache.
  registerWorldFeedHandlers();
  // Mausam ("Around you"): MET Norway, main process mein cache.
  registerWeatherHandlers();
  // Settings → Tutorials: app ke saath aane wali videos (bahar ke player mein kholna).
  registerTutorialHandlers({ getMediaDir });
  // Desktop automation & input handlers
  try {
    registerDesktopHandlers();
  } catch (err) {
    console.warn('[IPC] registerDesktopHandlers error:', err?.message || err);
  }

  // ARIAL Remote companion server handlers
  try {
    registerRemoteHandlers({
      getRemoteServer: () => _remoteServer,
      getRemoteCoordinator: () => _remoteCoordinator,
    });
  } catch (err) {
    console.warn('[IPC] registerRemoteHandlers error:', err?.message || err);
  }

  // ARIAL v3.1.28 feature handlers (78 languages, Voice Recognition, Startup, Chat clear, Visual Memories)
  try {
    registerV3128Handlers();
  } catch (err) {
    console.warn('[IPC] registerV3128Handlers error:', err?.message || err);
  }

  // Media playback & control handlers
  try {
    const { createMediaBrowser } = require('../../services/media-browser');
    createMediaBrowser().register();
  } catch (err) {
    console.warn('[IPC] registerMediaHandlers error:', err?.message || err);
  }

  // Default fallback handlers for gesture, ptt, and presence so that invoke() NEVER fails
  // even if services are still initializing, disabled, or running in headless/test environments.
  const { ipcMain } = require('electron');
  const fallbackHandle = (ch, fn) => {
    try { ipcMain.removeHandler(ch); } catch (_) {}
    ipcMain.handle(ch, fn);
  };
  const fallbackMap = {
    ...(_gestureControl ? {} : {
      'gesture:get-state': () => ({ phase: 'off', prefs: { reach: 'medium', naturalScroll: true }, error: '', delegate: '' }),
      'gesture:hud-init': () => ({ phase: 'off', prefs: { reach: 'medium', naturalScroll: true }, error: '', delegate: '' }),
      'gesture:hud': () => ({ success: true }),
      'gesture:set-prefs': (_e, patch) => ({ phase: 'off', prefs: { reach: 'medium', naturalScroll: true, ...(patch || {}) }, error: '', delegate: '' }),
      'gesture:start': () => ({ phase: 'off', prefs: { reach: 'medium', naturalScroll: true }, error: 'Gesture control unavailable', delegate: '' }),
      'gesture:stop': () => ({ phase: 'off', prefs: { reach: 'medium', naturalScroll: true }, error: '', delegate: '' }),
    }),
    ...(_desktopPresence ? {} : {
      'presence:get-state': () => ({ phase: 'off', prefs: { enabled: false }, status: 'idle' }),
      'presence:set-prefs': (_e, patch) => ({ success: true }),
      'presence:go-desktop': () => ({ phase: 'off', prefs: { enabled: true }, status: 'idle' }),
      'presence:host-ready': () => ({ success: true }),
      'presence:snapshot': () => ({ success: true }),
      'presence:frame': () => ({ success: true }),
      'presence:overlay-ready': () => ({ success: true }),
      'presence:hit': () => ({ success: true }),
      'presence:command': () => ({ success: true }),
      'presence:open-main': () => ({ success: true }),
      'presence:wallpaper-ready': () => ({ success: true }),
    }),
    ...(_pushToTalk ? {} : {
      'ptt:get-state': () => ({ enabled: false, shortcut: '', key: '', mode: 'toggle' }),
      'ptt:set-prefs': (_e, patch) => ({ success: true }),
      'ptt:recording': () => ({ success: true }),
    }),
  };
  for (const [channel, handler] of Object.entries(fallbackMap)) {
    fallbackHandle(channel, handler);
  }
}

function setMainWindow(win) {
  _mainWindow = win;
  if (_faceLockManager?.setWindow) _faceLockManager.setWindow(win);
  if (_computerManager?.setWindow) _computerManager.setWindow(win);
  if (_awarenessManager?.setWindow) _awarenessManager.setWindow(win);
  if (_voiceBetaManager?.setWindow) _voiceBetaManager.setWindow(win);
}
function getMainWindow() { return _mainWindow; }
function getComputerManager() { return _computerManager; }
function setComputerManager(mgr) {
  _computerManager = mgr;
  if (_mainWindow && _computerManager?.setWindow) {
    _computerManager.setWindow(_mainWindow);
  }
}
function getAwarenessManager() { return _awarenessManager; }
function setAwarenessManager(mgr) {
  _awarenessManager = mgr;
  if (_mainWindow && _awarenessManager?.setWindow) {
    _awarenessManager.setWindow(_mainWindow);
  }
}
function getMemoryService() { return _memoryService; }
function setMemoryService(svc) { _memoryService = svc; }
function getFaceLockManager() { return _faceLockManager; }
function setFaceLockManager(mgr) {
  _faceLockManager = mgr;
  if (_mainWindow && _faceLockManager?.setWindow) {
    _faceLockManager.setWindow(_mainWindow);
  }
}
function getVoiceBetaManager() { return _voiceBetaManager; }
function setVoiceBetaManager(mgr) {
  _voiceBetaManager = mgr;
  if (_mainWindow && _voiceBetaManager?.setWindow) {
    _voiceBetaManager.setWindow(_mainWindow);
  }
}
function getFileMemoryService() { return _fileMemoryService; }
function setFileMemoryService(svc) { _fileMemoryService = svc; }
function getSubAgentManager() { return _subAgentManager; }
function setSubAgentManager(mgr) { _subAgentManager = mgr; }
function getRemoteServer() { return _remoteServer; }
function setRemoteServer(srv) { _remoteServer = srv; }

module.exports = {
  setGestureControl,
  setDesktopPresence,
  setPushToTalk,
  registerDomainHandlers,
  setMainWindow,
  getMainWindow,
  getComputerManager,
  setComputerManager,
  getAwarenessManager,
  setAwarenessManager,
  getMemoryService,
  setMemoryService,
  getFaceLockManager,
  setFaceLockManager,
  getVoiceBetaManager,
  setVoiceBetaManager,
  getFileMemoryService,
  setFileMemoryService,
  getSubAgentManager,
  setSubAgentManager,
  getRemoteServer,
  setRemoteServer,
  getRemoteCoordinator,
  setRemoteCoordinator,
};

function getRemoteCoordinator() { return _remoteCoordinator; }
function setRemoteCoordinator(coord) { _remoteCoordinator = coord; }

function setGestureControl(mgr) { _gestureControl = mgr; }
function setDesktopPresence(mgr) { _desktopPresence = mgr; }
function setPushToTalk(mgr) { _pushToTalk = mgr; }
