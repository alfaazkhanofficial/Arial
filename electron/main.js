
// ==============================================================================
// ARIAL - Main Process (Clean Reconstructed Source)
// ==============================================================================

const { app, BrowserWindow, dialog, ipcMain, screen, nativeImage, shell, Tray, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { createBootLogger, attachWindowRecovery } = require('./services/main-resilience');
const { isQuietLaunch } = require('./services/launch-at-login');
const { refreshShellIconsOnce } = require('./services/shell-icon-refresh');

app.name = 'ARIAL';

const bootLog = path.join(process.env.APPDATA || '', 'stonic_gen3', 'app_boot.log');
const bootLogger = createBootLogger({ logPath: bootLog });
bootLogger.attachStreamGuards();
bootLogger.appendLine('[BOOT] ' + new Date().toISOString() + ' PID=' + process.pid + ' App loaded from ' + __dirname);

// Global uncaught exception and unhandled rejection hooks
process.on('uncaughtException', (err) => {
  if (err && err.code === 'EPIPE') {
    bootLogger.onStreamError(err);
    return;
  }
  const errMsg = '[ERROR] ' + new Date().toISOString() + ' PID=' + process.pid + ' Uncaught Exception: ' + (err && err.stack ? err.stack : err);
  bootLogger.appendLine(errMsg);
  console.error('[UNCAUGHT_EXCEPTION]', err);
});

process.on('unhandledRejection', (reason) => {
  const errMsg = '[ERROR] ' + new Date().toISOString() + ' PID=' + process.pid + ' Unhandled Rejection: ' + (reason && reason.stack ? reason.stack : reason);
  bootLogger.appendLine(errMsg);
  console.error('[UNHANDLED_REJECTION]', reason);
});

const isDryRun = process.argv.includes('--dry-run') || process.argv.includes('--test-boot') || process.env.ANIA_DRY_RUN === '1' || process.env.STONIC_DRY_RUN === '1';

// Bootstrap & Paths
const { ensureStonicDirectories, getStonicBootstrapDir } = require('./main/bootstrap/stonic-bootstrap');
const { createPaths } = require('./main/shared/paths');
const { createStaticHandler } = require('./services/static-server');

// IPC & Domain Handlers
const {
  registerDomainHandlers,
  setMainWindow,
  setComputerManager,
  setAwarenessManager,
  setMemoryService,
  setFaceLockManager,
  setVoiceBetaManager,
  setFileMemoryService,
  setVoiceIdService,
  setSubAgentManager,
  setGestureControl,
  setDesktopPresence,
  setPushToTalk,
  setRemoteServer,
  setRemoteCoordinator,
} = require('./main/ipc/index');

// Core Services & Managers
const { MemoryService } = require('./services/memory/service');
const { FileMemoryService } = require('./services/file-memory/service');
const { VoiceIdService, voicesRootFor, voiceWorkerLaunch } = require('./services/voice-id');
const { VoiceBetaManager } = require('./services/voice-beta-manager');
const { ComputerManager } = require('./services/computer-manager');
const { FaceLockManager } = require('./services/facelock-manager');
const { AwarenessManager } = require('./services/awareness-manager');
const { SubAgentManager } = require('./services/sub-agent-manager');
const { PushToTalk } = require('./services/push-to-talk');
const { DesktopPresence } = require('./services/desktop-presence');
const { GestureControl } = require('./services/gesture-control');
const { RemoteServer } = require('./services/remote-server');
const { ArialRemoteCoordinator } = require('../desktop/remote');
const { syncPairingPopupCard } = require('./services/pair-popup');

let mainWindow = null;
let appTray = null;
let productionServer = null;
let productionPort = 5173;
let faceLockManager = null;
let pushToTalk = null;
let desktopPresence = null;
let gestureControl = null;
let subAgentManager = null;
let voiceBetaManager = null;
let voiceIdService = null;
let computerManager = null;
let awarenessManager = null;
let remoteServer = null;
let remoteCoordinator = null;

/**
 * Resolve the media/videos directory where tutorial videos live.
 */
function getMediaDir() {
  const candidatePaths = [
    path.join(process.resourcesPath || '', 'videos'),
    path.join(__dirname, '../resources/videos'),
    path.join(__dirname, '../../resources/videos'),
    path.join(__dirname, '../dist/videos'),
    path.join(__dirname, '../videos'),
    path.join(__dirname, '../../videos'),
    path.join(process.cwd(), 'videos'),
    path.join(process.cwd(), 'installer'),
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) return p;
  }
  return path.join(__dirname, '../dist/videos');
}

/**
 * Helper to load pages into auxiliary windows (overlay, HUD, etc.)
 */
function loadAuxPage(win, query = '', label = 'Page') {
  if (!win || win.isDestroyed()) return;
  const isDev = process.env.NODE_ENV === 'development';
  const url = isDev ? `http://localhost:5173${query}` : `http://127.0.0.1:${productionPort}${query}`;
  win.loadURL(url);
}

/**
 * Start the local HTTP production server to serve the SPA renderer.
 */
function startProductionServer() {
  return new Promise((resolve, reject) => {
    const distPath = path.join(__dirname, '../dist');
    const handler = createStaticHandler({ distPath, getMediaDir });
    const server = http.createServer(handler);
    const PREFERRED_PORT = 5173;

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.warn(`[ARIAL] Preferred port ${PREFERRED_PORT} in use, picking available port...`);
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          productionPort = addr.port;
          console.log(`[ARIAL] Local production server active at http://127.0.0.1:${productionPort}`);
          try { fs.appendFileSync(bootLog, '[BOOT] ' + new Date().toISOString() + ' PID=' + process.pid + ' Production server active at http://127.0.0.1:' + productionPort + '\n'); } catch (_) {}
          productionServer = server;
          resolve(productionPort);
        });
      } else {
        console.error('[ARIAL] Failed to start production server:', err);
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      const addr = server.address();
      productionPort = addr.port;
      console.log(`[ARIAL] Local production server active at http://127.0.0.1:${productionPort}`);
      try { fs.appendFileSync(bootLog, '[BOOT] ' + new Date().toISOString() + ' PID=' + process.pid + ' Production server active at http://127.0.0.1:' + productionPort + '\n'); } catch (_) {}
      productionServer = server;
      resolve(productionPort);
    });
  });
}

/**
 * Setup system tray icon and tooltip.
 */
function setupTray(iconPath) {
  try {
    if (appTray) {
      appTray.setToolTip('ARIAL');
      return appTray;
    }
    if (fs.existsSync(iconPath)) {
      let trayImage = nativeImage.createFromPath(iconPath);
      if (!trayImage.isEmpty()) {
        trayImage = trayImage.resize({ width: 16, height: 16 });
      }
      appTray = new Tray(trayImage);
      appTray.setToolTip('ARIAL');
      const contextMenu = Menu.buildFromTemplate([
        { label: 'Open ARIAL', click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } } },
        { type: 'separator' },
        { label: 'Quit', click: () => { app.quit(); } }
      ]);
      appTray.setContextMenu(contextMenu);
      appTray.on('click', () => {
        if (mainWindow) {
          if (mainWindow.isVisible()) {
            mainWindow.focus();
          } else {
            mainWindow.show();
          }
        }
      });
    }
  } catch (trayErr) {
    console.warn('[ARIAL] Tray initialization note:', trayErr.message);
  }
  return appTray;
}

/**
 * Create the primary application BrowserWindow.
 */
async function createWindow() {
  const cursorPoint = screen.getCursorScreenPoint();
  const currentDisplay = screen.getDisplayNearestPoint(cursorPoint);
  const { width: workWidth, height: workHeight } = currentDisplay.workAreaSize;

  const initialWidth = Math.min(1360, Math.max(1024, Math.floor(workWidth * 0.88)));
  const initialHeight = Math.min(900, Math.max(680, Math.floor(workHeight * 0.88)));

  let logoPath = path.join(__dirname, '../dist/logo.png');
  if (!fs.existsSync(logoPath)) {
    logoPath = path.join(__dirname, '../resources/public/logo.png');
  }

  mainWindow = new BrowserWindow({
    title: 'ARIAL',
    width: initialWidth,
    height: initialHeight,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: '#8c8c8c',
      height: 38,
    },
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    icon: fs.existsSync(logoPath) ? nativeImage.createFromPath(logoPath) : undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      devTools: true,
      webviewTag: true,
      webSecurity: true,
    },
  });

  mainWindow.setTitle('ARIAL');
  setupTray(logoPath);

  setMainWindow(mainWindow);
  if (faceLockManager?.setWindow) faceLockManager.setWindow(mainWindow);
  if (pushToTalk?.setWindow) pushToTalk.setWindow(mainWindow);
  if (desktopPresence?.attachMainWindow) desktopPresence.attachMainWindow(mainWindow);
  if (gestureControl?.setWindow) gestureControl.setWindow(mainWindow);

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const text = '[RENDERER-CONSOLE:' + level + '] ' + message + ' (' + sourceId + ':' + line + ')';
    bootLogger.appendLine(text);
    console.log(text);
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    const errText = '[ERROR] ' + new Date().toISOString() + ' PID=' + process.pid + ' WebContents failed to load: ' + errorDescription + ' (' + errorCode + ') at ' + validatedURL;
    bootLogger.appendLine(errText);
    console.error(errText);
  });

  attachWindowRecovery(mainWindow, {
    dialog,
    onQuit: () => app.quit(),
  });

  // Ready to show event
  mainWindow.once('ready-to-show', () => {
    bootLogger.appendLine('[BOOT] ' + new Date().toISOString() + ' PID=' + process.pid + ' Main window ready-to-show event fired.');
    const quietStart = isQuietLaunch() && !isDryRun;
    if (!quietStart) {
      mainWindow.show();
      console.log(`[ARIAL] Main window displayed with title '${mainWindow.getTitle()}'.`);
    } else {
      console.log('[ARIAL] Quiet launch active; staying ready in tray.');
    }

    if (isDryRun) {
      bootLogger.appendLine('[BOOT] ' + new Date().toISOString() + ' PID=' + process.pid + ' Dry-run boot test passed successfully with title \'' + mainWindow.getTitle() + '\'. Exiting cleanly.');
      console.log(`[ARIAL] Dry-run boot test passed successfully with title '${mainWindow.getTitle()}'.`);
      setTimeout(() => {
        app.exit(0);
      }, 1000);
    }
  });

  // Load URL
  const isDev = process.env.NODE_ENV === 'development';
  if (isDev) {
    console.log('[ARIAL] Development mode: loading http://localhost:5173');
    mainWindow.loadURL('http://localhost:5173');
  } else {
    try {
      await startProductionServer();
      mainWindow.loadURL(`http://127.0.0.1:${productionPort}`);
    } catch (e) {
      console.error('[ARIAL] Production server failed, falling back to direct file load:', e);
      mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
  }

  // Handle external navigation safely
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:') || url.startsWith('http:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    setMainWindow(null);
    if (faceLockManager?.setWindow) faceLockManager.setWindow(null);
    if (pushToTalk?.setWindow) pushToTalk.setWindow(null);
    if (gestureControl?.setWindow) gestureControl.setWindow(null);
  });
}

// ==============================================================================
// App Lifecycle
// ==============================================================================

app.whenReady().then(async () => {
  console.log('[ARIAL] Application initializing...');
  bootLogger.appendLine('[BOOT] ' + new Date().toISOString() + ' PID=' + process.pid + ' Application initializing...');

  void refreshShellIconsOnce({ app, isPackaged: app.isPackaged, delayMs: 20000 });

  // 1. Initialize user documents & bootstrap files (Documents/Stonic Data)
  const dataDir = ensureStonicDirectories(app);
  console.log('[ARIAL] Data root initialized:', dataDir);

  const userDataDir = app.getPath('userData');

  // 2. Instantiate core service managers
  try {
    const runtimePaths = createPaths(app);
    const memoryService = new MemoryService({ rootDir: userDataDir, ownerKey: 'default' });
    const fileMemoryService = new FileMemoryService({ rootDir: userDataDir, ownerProvider: () => 'default' });
    const voiceBetaMgr = new VoiceBetaManager({
      userDataDir,
      getAppGeminiKey: () => {
        try {
          const keyStore = require('./services/key-store');
          const res = keyStore.readKey(runtimePaths.getSecretKeyPath(), ['apiKey', 'geminiKey', 'key']);
          return (res && res.saved && typeof res.value === 'string' && res.value.trim()) ? res.value.trim() : (process.env.GEMINI_API_KEY || '');
        } catch (_) {
          return process.env.GEMINI_API_KEY || '';
        }
      },
      getAppOpenRouterKey: () => {
        try {
          const keyStore = require('./services/key-store');
          const res = keyStore.readKey(runtimePaths.getOpenRouterKeyPath(), ['apiKey', 'openrouterKey', 'openrouterApiKey', 'key']);
          return (res && res.saved && typeof res.value === 'string' && res.value.trim()) ? res.value.trim() : (process.env.OPENROUTER_API_KEY || '');
        } catch (_) {
          return process.env.OPENROUTER_API_KEY || '';
        }
      },
      recallNote: async ({ text, chatId } = {}) => {
        try {
          const { ensureServices } = require('./main/ipc/chat-handlers');
          return await ensureServices().chatIndex.autoRecall({ text, chatId });
        } catch (_) {
          return { note: null, off: false };
        }
      },
    });
    voiceBetaManager = voiceBetaMgr;
    const resolveVoiceAccountKey = () => {
      try {
        const profPath = path.join(userDataDir, 'user_profile.json');
        if (fs.existsSync(profPath)) {
          const data = JSON.parse(fs.readFileSync(profPath, 'utf8'));
          const id = String(data?.accountId || data?.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
          if (id) return id;
        }
      } catch (_) {}
      return 'local';
    };
    voiceIdService = new VoiceIdService({
      voicesRoot: voicesRootFor(app.getPath('appData')),
      ownerProvider: resolveVoiceAccountKey,
      launch: () => voiceWorkerLaunch({ userDataDir, baseEnv: process.env }),
      emit: (channel, payload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(channel, payload);
        }
      },
      onChange: () => voiceBetaMgr.pushPeople(),
      support: () => voiceBetaMgr.peopleSupport(),
      log: (lvl, msg) => {
        if (lvl === 'error') console.error(msg);
        else if (lvl === 'warn') console.warn(msg);
        else console.log(msg);
      },
    });
    const { ComputerOverlay } = require('./services/computer-overlay');
    const voiceRuntime = require('./services/voice-runtime');
    const voiceOverlay = new ComputerOverlay({
      onStop: () => voiceBetaMgr.interruptWork(),
      runtime: voiceRuntime,
    });
    voiceBetaMgr.setVoices(voiceIdService);
    voiceBetaMgr.setFileMemory(fileMemoryService);
    voiceBetaMgr.setOverlay(voiceOverlay);
    setVoiceIdService(voiceIdService);
    computerManager = new ComputerManager({ prewarm: false });
    const computerOverlay = new ComputerOverlay({
      onStop: () => computerManager.stop(),
    });
    computerManager.setOverlay(computerOverlay);
    computerManager.onEvent = (ev) => voiceBetaMgr.onComputerEvent(ev);
    app.once('before-quit', () => {
      try { voiceOverlay.destroy(); } catch (_) {}
      try { computerOverlay.destroy(); } catch (_) {}
    });
    faceLockManager = new FaceLockManager({ userDataDir });
    awarenessManager = new AwarenessManager({ userDataDir });
    subAgentManager = new SubAgentManager({ userDataDir });

    try {
      pushToTalk = new PushToTalk({ userDataDir, isLocked: () => faceLockManager?.isLocked?.() || false });
      pushToTalk.registerIpc();
      console.log('[ARIAL] PushToTalk registered.');
    } catch (pttErr) {
      console.warn('[ARIAL] PushToTalk registration note:', pttErr.message);
    }

    try {
      desktopPresence = new DesktopPresence({
        userDataDir,
        loadPage: loadAuxPage,
        isLocked: () => faceLockManager?.isLocked?.() || false,
      });
      desktopPresence.registerIpc();
      desktopPresence.watchScreenAgent(voiceOverlay);
      desktopPresence.watchScreenAgent(computerOverlay);
      console.log('[ARIAL] DesktopPresence registered.');
    } catch (presErr) {
      console.warn('[ARIAL] DesktopPresence registration note:', presErr.message);
    }

    try {
      gestureControl = new GestureControl({
        userDataDir,
        loadPage: loadAuxPage,
        isLocked: () => faceLockManager?.isLocked?.() || false,
      });
      gestureControl.registerIpc();
      console.log('[ARIAL] GestureControl registered.');
    } catch (gestErr) {
      console.warn('[ARIAL] GestureControl registration note:', gestErr.message);
    }

    setMemoryService(memoryService);
    setFileMemoryService(fileMemoryService);
    setVoiceBetaManager(voiceBetaManager);
    setComputerManager(computerManager);
    setFaceLockManager(faceLockManager);
    setAwarenessManager(awarenessManager);
    setSubAgentManager(subAgentManager);
    setGestureControl(gestureControl);
    setDesktopPresence(desktopPresence);
    setPushToTalk(pushToTalk);

    try {
      const paths = require('./main/shared/paths');
      const keyStore = require('./services/key-store');
      const activeCharSvc = require('./services/active-character');
      remoteServer = new RemoteServer({
        userDataDir,
        getMainWindow: () => mainWindow,
        getComputerManager: () => computerManager,
        getVoiceBetaManager: () => voiceBetaManager,
        getVoiceProfile: () => voiceBetaManager?.getRemoteVoiceProfile?.() || null,
        getFileMemoryService: () => fileMemoryService,
        getActiveCharacter: () => activeCharSvc.getActiveCharacter(),
        setActiveCharacter: (p) => activeCharSvc.setActiveCharacter(p),
        getConfiguredProviders: () => {
          const keyStore = require('./services/key-store');
          const secretPath = runtimePaths.getSecretKeyPath();
          const geminiRes = keyStore.readKey(secretPath, ['apiKey', 'geminiKey', 'key']);
          const nvidiaRes = keyStore.readKey(secretPath, ['nvidiaKey', 'nvidiaApiKey']);
          const orRes = keyStore.readKey(runtimePaths.getOpenRouterKeyPath(), ['apiKey', 'openrouterKey', 'openrouterApiKey', 'key']);
          const antRes = keyStore.readKey(runtimePaths.getAnthropicKeyPath(), ['apiKey', 'anthropicKey', 'anthropicApiKey', 'key']);
          const oaiRes = keyStore.readKey(runtimePaths.getOpenAIKeyPath(), ['apiKey', 'openaiKey', 'openaiApiKey', 'key']);
          const groqRes = keyStore.readKey(runtimePaths.getGroqKeyPath(), ['apiKey', 'groqKey', 'groqApiKey', 'key']);
          const providers = [];
          const geminiKey = geminiRes.saved && geminiRes.value ? geminiRes.value : (process.env.GEMINI_API_KEY || '');
          const nvidiaKey = nvidiaRes.saved && nvidiaRes.value ? nvidiaRes.value : (process.env.NVIDIA_API_KEY || '');
          const openrouterKey = orRes.saved && orRes.value ? orRes.value : (process.env.OPENROUTER_API_KEY || '');
          const anthropicKey = antRes.saved && antRes.value ? antRes.value : (process.env.ANTHROPIC_API_KEY || '');
          const openaiKey = oaiRes.saved && oaiRes.value ? oaiRes.value : (process.env.OPENAI_API_KEY || '');
          const groqKey = groqRes.saved && groqRes.value ? groqRes.value : (process.env.GROQ_API_KEY || '');
          if (geminiKey) providers.push('Google Gemini');
          if (nvidiaKey) providers.push('NVIDIA');
          if (openrouterKey) providers.push('OpenRouter');
          if (anthropicKey) providers.push('Anthropic Claude');
          if (openaiKey) providers.push('OpenAI');
          if (groqKey) providers.push('Groq');
          return { providers, geminiKey, nvidiaKey, openrouterKey, anthropicKey, openaiKey, groqKey, activeModel: 'gemini-3.5-flash-lite' };
        },
        onStatusChange: async () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            try {
              const { buildRemoteUiStatus } = require('./main/ipc/remote-handlers');
              const uiStatus = await buildRemoteUiStatus(remoteServer);
              mainWindow.webContents.send('remote:status-changed', uiStatus);
            } catch (_) {}
          }
        },
      });
      await remoteServer.start();
      setRemoteServer(remoteServer);
      if (voiceBetaManager) {
        voiceBetaManager.onStateEvent = (payload) => remoteServer?.syncDesktopAgentState?.(payload?.state, payload || {});
        voiceBetaManager.onWorkEvent = (ev) => {
          remoteServer?.syncDesktopWorkEvent?.(ev);
          if (!ev || typeof ev !== 'object') return;
          const runKey = ev.runId || ev.taskId || ev.id || `${Date.now()}`;
          if (ev.kind === 'done') {
            if (ev.status === 'completed') {
              remoteCoordinator?.notifications?.enqueueEvent({
                eventId: `work:${runKey}:done`,
                eventType: 'task_finished',
                title: ev.goal ? `Finished: ${String(ev.goal).slice(0, 72)}` : 'ARIAL finished your task',
                body: String(ev.report || ev.summary || 'Task completed on your PC.').slice(0, 240),
                route: '/?page=tasks',
                tag: `work:${runKey}`,
              });
            } else if (ev.status === 'failed') {
              remoteCoordinator?.notifications?.enqueueEvent({
                eventId: `work:${runKey}:failed`,
                eventType: 'task_failed',
                title: ev.goal ? `Failed: ${String(ev.goal).slice(0, 72)}` : 'ARIAL task failed',
                body: String(ev.error || ev.report || 'A background task failed on your PC.').slice(0, 240),
                route: '/?page=tasks',
                tag: `work:${runKey}`,
                urgent: true,
              });
            }
          } else if (ev.kind === 'approval_needed' || ev.kind === 'confirm') {
            remoteCoordinator?.notifications?.enqueueEvent({
              eventId: `work-approval:${runKey}`,
              eventType: 'approval_needed',
              title: 'Approval needed on PC',
              body: String(ev.prompt || ev.target || ev.action || 'ARIAL needs your confirmation.').slice(0, 240),
              route: '/?page=home',
              tag: `work-approval:${runKey}`,
              urgent: true,
            });
          }
        };
      }
      if (computerManager) {
        computerManager.onEvent = (ev) => {
          remoteServer?.syncDesktopComputerEvent?.(ev);
          if (!ev || typeof ev !== 'object') return;
          if (ev.event === 'task_done') {
            const runKey = ev.taskId || ev.runId || ev.id || `${Date.now()}`;
            const failed = ev.ok === false || Boolean(ev.error);
            remoteCoordinator?.notifications?.enqueueEvent({
              eventId: `cua:${runKey}:${failed ? 'failed' : 'done'}`,
              eventType: failed ? 'task_failed' : 'task_finished',
              title: failed ? 'Computer task failed' : 'Computer task finished',
              body: String(ev.error || ev.summary || ev.report || ev.goal || 'Desktop automation update.').slice(0, 240),
              route: '/?page=tasks',
              tag: `cua:${runKey}`,
              urgent: failed,
            });
          }
        };
      }
      console.log(`[ARIAL] Remote companion server active at ${remoteServer.getPairingInfo().baseUrl}`);
    } catch (remoteErr) {
      console.warn('[ARIAL] Remote server startup note:', remoteErr.message);
    }

    try {
      const activeCharSvc = require('./services/active-character');
      const { createPcBrainRunner } = require('../desktop/remote/brain');
      const { createPcVoiceSynthesizer } = require('../desktop/remote/tts');
      const keyStore = require('./services/key-store');
      const notifySyncChanged = (res) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('remote:sync-changed', res);
        try {
          for (const dev of remoteCoordinator?.pairing?.listDevices?.() || []) {
            remoteCoordinator.sendToDevice(dev.deviceId, 'sync.changed', res);
          }
        } catch (_) {}
      };
      remoteCoordinator = new ArialRemoteCoordinator({
        userDataDir,
        safeStorage,
        BrowserWindow,
        ipcMain,
        isFaceLocked: () => faceLockManager?.isLocked?.() || false,
        runBrain: createPcBrainRunner({
          paths: runtimePaths,
          keyStore,
          getFileMemoryService: () => fileMemoryService,
          getComputerManager: () => computerManager,
          getSubAgentManager: () => subAgentManager,
          getSyncStore: () => remoteCoordinator?.sync || null,
          onSyncChanged: notifySyncChanged,
          isFaceLocked: () => faceLockManager?.isLocked?.() || false,
        }),
        synthesizeVoice: createPcVoiceSynthesizer({
          paths: runtimePaths,
          keyStore,
          getVoiceProfile: () => voiceBetaManager?.getRemoteVoiceProfile?.(),
        }),
        onSyncChanged: (res) => {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('remote:sync-changed', res);
        },
        getCharacters: () => {
          const active = activeCharSvc.getActiveCharacter?.() || {};
          const list = Object.entries(activeCharSvc.KNOWN_CHARACTERS || {}).map(([id, c]) => ({ id, ...c }));
          return { characters: list, activeCharacterId: active.characterId, look: active.look || 'waves' };
        },
        setCharacter: (payload) => {
          const next = typeof payload === 'string'
            ? { characterId: payload }
            : { characterId: payload?.characterId, look: payload?.look };
          const updated = activeCharSvc.setActiveCharacter(next);
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('active-character-changed', updated);
          return updated;
        },
        isPcVoiceBusy: () => Boolean(voiceBetaManager?.isRunning?.()),
      });
      setRemoteCoordinator(remoteCoordinator);
      const pushCloudStatus = () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          const pendingPair = remoteCoordinator.pairing.activeSession?.pendingRequest || null;
          mainWindow.webContents.send('remote:cloud-status', {
            enabled: remoteCoordinator.pairing.isRemoteEnabled(),
            relayConnected: Boolean(remoteCoordinator.relay?.connected),
            devices: remoteCoordinator.pairing.listDevices(),
            pendingPair,
          });
          syncPairingPopupCard(mainWindow, pendingPair);
        }
      };
      remoteCoordinator.onNotificationStateChanged = (st) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('remote:notifications-state', st);
        }
      };
      try {
        const { powerMonitor } = require('electron');
        powerMonitor.on('on-battery', () => {
          const activeWork = Boolean(voiceBetaManager?._activeWork || computerManager?._running || computerManager?.isBusy?.());
          if (!activeWork) return;
          remoteCoordinator?.notifications?.enqueueEvent({
            eventId: `pc-battery:${Math.floor(Date.now() / 300000)}`,
            eventType: 'pc_alert',
            title: 'PC switched to battery power',
            body: 'Your laptop is now on battery while ARIAL has work running.',
            route: '/?page=notifications',
            tag: 'pc-battery',
          });
        });
      } catch {}
      remoteCoordinator.relay.on('status', pushCloudStatus);
      remoteCoordinator.relay.on('pair-request', pushCloudStatus);
      remoteCoordinator.start();
      app.once('before-quit', () => { try { remoteCoordinator?.stop?.(); } catch (_) {} });
      console.log('[ARIAL] ARIAL Remote coordinator initialized.');
    } catch (coordErr) {
      console.warn('[ARIAL] ARIAL Remote coordinator note:', coordErr.message);
    }

    try {
      const { ArialAutoUpdater } = require('./services/arial-updater');
      const arialUpdater = new ArialAutoUpdater({
        app,
        ipcMain,
        userDataDir,
        getMainWindow: () => mainWindow,
        teardownBeforeInstall: () => {
          try { remoteServer?.stop?.(); } catch (_) {}
          try { remoteCoordinator?.stop?.(); } catch (_) {}
          try { voiceBetaManager?.shutdown?.(); } catch (_) {}
          try { computerManager?.shutdown?.(); } catch (_) {}
        },
      });
      arialUpdater.init();
      app.once('before-quit', () => {
        try { arialUpdater.stop?.(); } catch (_) {}
      });
      console.log('[ARIAL] Auto-updater initialized.');
    } catch (updErr) {
      console.warn('[ARIAL] Auto-updater note:', updErr.message);
    }

    console.log('[ARIAL] Core managers registered.');
  } catch (err) {
    console.warn('[ARIAL] Non-critical service initialization note:', err.message);
  }

  // 3. Register Domain IPC Handlers
  registerDomainHandlers({ getMediaDir });
  console.log('[ARIAL] IPC domain handlers registered.');
  try { fs.appendFileSync(bootLog, '[BOOT] ' + new Date().toISOString() + ' PID=' + process.pid + ' Core managers & IPC domain handlers registered.\n'); } catch (_) {}

  // 4. Create Main Application Window
  await createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

let _didShutdown = false;
function shutdownAllServices() {
  if (_didShutdown) return;
  _didShutdown = true;
  if (appTray) {
    try { appTray.destroy(); } catch (_) {}
    appTray = null;
  }
  for (const [svc, method] of [
    [remoteCoordinator, 'stop'],
    [remoteServer, 'stop'],
    [voiceBetaManager, 'shutdown'],
    [voiceIdService, 'close'],
    [computerManager, 'shutdown'],
    [awarenessManager, 'stop'],
    [pushToTalk, 'shutdown'],
    [desktopPresence, 'shutdown'],
    [gestureControl, 'shutdown'],
  ]) {
    if (svc && typeof svc[method] === 'function') {
      try { svc[method](); } catch (_) {}
    }
  }
  try {
    const { shutdownChatServices } = require('./main/ipc/chat-handlers');
    void shutdownChatServices();
  } catch (_) {}
  if (productionServer) {
    try { productionServer.close(); } catch (_) {}
    productionServer = null;
  }
}

app.on('before-quit', () => {
  shutdownAllServices();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    shutdownAllServices();
    app.quit();
  }
});
