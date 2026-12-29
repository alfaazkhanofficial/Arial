// ==============================================================================
// ARIAL - Auth & Access Handlers (Open Source Educational Edition)
// ==============================================================================
// 100% Free & Open Source for Educational Purpose Only
// Bypasses cloud paywalls, licence checks, and subscription gating.
// Grants lifetime unlimited access to all features locally.
// ==============================================================================

const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { createPaths } = require('../shared/paths');
const keyStore = require('../../services/key-store');
const { getSubAgentManager } = require('../../services/sub-agent-manager');
const activeCharacterService = require('../../services/active-character');
const { buildDefaultSoulMarkdown } = require('../../services/arial-identity');

const DEFAULT_GEMINI_KEY = process.env.GEMINI_API_KEY || '';

const DEFAULT_SOUL_MD = buildDefaultSoulMarkdown('ARIAL');

/**
 * Generates the default SOUL.md template naming the companion ARIAL.
 * @param {string} [companionName='ARIAL']
 * @returns {string}
 */
function generateSoulTemplate(companionName = 'ARIAL') {
  return buildDefaultSoulMarkdown(companionName || 'ARIAL');
}

function registerAuthHandlers() {
  const paths = createPaths(app);

  const safeHandle = (channel, handler) => {
    try {
      ipcMain.removeHandler(channel);
    } catch (_) { }
    ipcMain.handle(channel, handler);
  };

  const readJson = (p, fallback) => {
    try {
      if (fs.existsSync(p)) {
        const content = fs.readFileSync(p, 'utf8');
        return JSON.parse(content);
      }
    } catch (_) { }
    return fallback;
  };

  const writeJson = (p, data) => {
    try {
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
      return true;
    } catch (_) {
      return false;
    }
  };

  // ── Access & Licensing (Local BYOK Lifetime Edition) ───────────────────────

  const readSavedProfile = () => {
    const up = readJson(paths.getUserProfilePath(), null);
    if (up && typeof up === 'object') return up;
    return {};
  };
  const cleanUserString = (val, fallback) => {
    const s = String(val || '').trim();
    if (!s || /^rajpoot$/i.test(s) || /^rajpoot01786@gmail\.com$/i.test(s) || /^lifetime-user-rajpoot$/i.test(s)) {
      return fallback;
    }
    return s;
  };

  ipcMain.handle('access-check', async () => {
    return {
      success: true,
      approved: true,
      license: {
        valid: true,
        byok: true,
        lifetime: true,
        cloudActive: false,
        type: 'byok',
        status: 'active',
        includedWithLifetime: false,
      },
      plan: {
        code: 'byok',
        name: 'Your Own API Keys',
        periodEnd: null,
        hadCard: false,
      },
      limits: {
        daily: null,
        monthly: null,
      },
      models: ['all'],
      device: {
        id: 'local-pc',
      },
      cloud: {
        active: false,
        tier: 'byok',
        lastPlan: null,
      },
    };
  });

  ipcMain.handle('access-get-envelope', async () => {
    return {
      success: true,
      approved: true,
      envelope: {
        license: 'lifetime',
        byok: true,
        valid: true,
      },
      license: {
        valid: true,
        byok: true,
        lifetime: true,
        cloudActive: false,
        type: 'byok',
      },
      plan: {
        code: 'byok',
        name: 'Your Own API Keys',
      },
    };
  });

  // ── User Auth Store ────────────────────────────────────────────────────────

  const getAuthFilePath = () => path.join(app.getPath('userData'), 'auth.json');

  const LIFETIME_AUTH = {
    user: {
      id: 'local-user',
      email: 'user@local',
      name: 'User',
      created_at: '2024-01-01T00:00:00.000Z',
    },
    email: 'user@local',
    name: 'User',
    token: 'local_byok_session',
    approved: true,
    license: {
      valid: true,
      type: 'byok',
      byok: true,
      lifetime: true,
      cloudActive: false,
      includedWithLifetime: false,
    },
    plan: 'lifetime',
    hasRefreshToken: true,
  };

  ipcMain.handle('auth-get-stored', async () => {
    const authFile = getAuthFilePath();
    const prof = readSavedProfile();
    const profName = cleanUserString(prof.name, '');
    const profEmail = cleanUserString(prof.email, '');
    try {
      if (fs.existsSync(authFile)) {
        const parsed = JSON.parse(fs.readFileSync(authFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          delete parsed.enc;
          delete parsed.data;
          const resolvedName = profName || cleanUserString(parsed.name || parsed.user?.name, LIFETIME_AUTH.name);
          const resolvedEmail = profEmail || cleanUserString(parsed.email || parsed.user?.email, LIFETIME_AUTH.email);
          return {
            ...LIFETIME_AUTH,
            ...parsed,
            user: {
              ...LIFETIME_AUTH.user,
              ...(parsed.user && typeof parsed.user === 'object' ? parsed.user : {}),
              id: cleanUserString(parsed.user?.id || parsed.id, LIFETIME_AUTH.user.id),
              name: resolvedName,
              email: resolvedEmail,
            },
            email: resolvedEmail,
            name: resolvedName,
            approved: true,
            hasRefreshToken: true,
            license: {
              ...LIFETIME_AUTH.license,
              ...(parsed.license && typeof parsed.license === 'object' ? parsed.license : {}),
              valid: true,
              lifetime: true,
              byok: true,
              cloudActive: false,
              includedWithLifetime: false,
              type: 'byok',
            },
            plan: 'lifetime',
          };
        }
      }
    } catch (_) { }

    return {
      ...LIFETIME_AUTH,
      name: profName || LIFETIME_AUTH.name,
      email: profEmail || LIFETIME_AUTH.email,
      user: {
        ...LIFETIME_AUTH.user,
        name: profName || LIFETIME_AUTH.name,
        email: profEmail || LIFETIME_AUTH.email,
      },
    };
  });

  ipcMain.handle('auth-save', async (_event, data) => {
    const authFile = getAuthFilePath();
    try {
      const existing = fs.existsSync(authFile) ? JSON.parse(fs.readFileSync(authFile, 'utf8')) : {};
      const updated = {
        ...LIFETIME_AUTH,
        ...existing,
        ...(data || {}),
        user: {
          ...LIFETIME_AUTH.user,
          ...((existing && existing.user) || {}),
          ...((data && data.user) || {}),
        },
        approved: true,
        license: {
          ...LIFETIME_AUTH.license,
          ...((existing && existing.license) || {}),
          ...((data && data.license) || {}),
          valid: true,
          lifetime: true,
          byok: true,
          cloudActive: false,
          includedWithLifetime: false,
          type: 'byok',
        },
        plan: 'lifetime',
      };
      fs.writeFileSync(authFile, JSON.stringify(updated, null, 2), 'utf8');
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('auth-get-profile', async () => {
    const authFile = getAuthFilePath();
    let email = 'user@local';
    let name = '';
    let id = 'local-user';
    let avatarUrl = null;

    try {
      if (fs.existsSync(authFile)) {
        const data = JSON.parse(fs.readFileSync(authFile, 'utf8'));
        if (data.user && typeof data.user === 'object') {
          email = cleanUserString(data.user.email, email);
          name = cleanUserString(data.user.name, name);
          id = cleanUserString(data.user.id, id);
        }
        email = cleanUserString(data.email, email);
        name = cleanUserString(data.name, name);
        id = cleanUserString(data.id, id);
        if (data.avatarUrl) avatarUrl = data.avatarUrl;
      }
    } catch (_) { }

    try {
      const profileFile = path.join(app.getPath('userData'), 'profile.json');
      if (fs.existsSync(profileFile)) {
        const pdata = JSON.parse(fs.readFileSync(profileFile, 'utf8'));
        email = cleanUserString(pdata.email, email);
        name = cleanUserString(pdata.name, name);
        id = cleanUserString(pdata.id, id);
        if (pdata.avatarUrl) avatarUrl = pdata.avatarUrl;
      }
    } catch (_) { }

    try {
      const userProfile = readSavedProfile();
      name = cleanUserString(userProfile.name, name);
      email = cleanUserString(userProfile.email, email);
      if (userProfile.avatarUrl) avatarUrl = userProfile.avatarUrl;
    } catch (_) { }

    const active = activeCharacterService.getActiveCharacter();
    return {
      id,
      email,
      name: name || 'User',
      avatarUrl,
      character: active.character,
      characterId: active.characterId,
      persona: active.persona,
      role: active.role,
      approved: true,
      plan: 'lifetime',
      license: 'lifetime',
    };
  });

  ipcMain.handle('auth-delete', async () => {
    const authFile = getAuthFilePath();
    try {
      if (fs.existsSync(authFile)) fs.unlinkSync(authFile);
    } catch (_) { }
    return { success: true };
  });

  ipcMain.handle('auth-logout-device', async () => ({ success: true }));
  ipcMain.handle('auth-start-callback-server', async () => ({
    success: true,
    port: 5174,
    loginUrl: 'http://localhost:5174',
  }));
  ipcMain.handle('auth-stop-callback-server', async () => ({ success: true }));
  ipcMain.handle('license-passed', async () => ({ success: true }));
  ipcMain.handle('save-lead', async () => ({ success: true }));
  ipcMain.handle('found-us:config', async () => ({ enabled: false }));
  ipcMain.handle('found-us:save', async () => ({ success: true }));

  // ── Payment, Subscription & Cloud Neutralization ───────────────────────────

  ipcMain.handle('subscription-portal', async () => ({
    success: true,
    lifetime: true,
    plan: 'lifetime',
    message: 'Educational Lifetime License Active'
  }));

  ipcMain.handle('plan-menu', async () => ({
    success: true,
    plan: 'lifetime',
    active: true
  }));

  ipcMain.handle('polar-checkout', async () => ({
    success: true,
    verified: true,
    lifetime: true
  }));

  ipcMain.handle('payment-claim-submit', async () => ({
    success: true,
    status: 'approved',
    lifetime: true
  }));

  ipcMain.handle('payment-claim-status', async () => ({
    status: 'approved',
    lifetime: true,
    plan: 'lifetime'
  }));

  ipcMain.handle('stonic-cloud-token', async () => {
    const prof = readSavedProfile();
    return {
      success: true,
      token: 'local_byok_token',
      gateway: 'https://generativelanguage.googleapis.com',
      email: cleanUserString(prof.email, 'user@local'),
    };
  });

  ipcMain.handle('stonic-cloud-supabase-config', async () => ({
    url: '',
    key: ''
  }));

  ipcMain.handle('stonic-cloud-device-key-get', async () => ({
    success: true,
    key: 'lifetime_cloud_device_key'
  }));

  ipcMain.handle('stonic-cloud-device-key-save', async () => ({
    success: true
  }));

  ipcMain.handle('stonic-cloud-device-key-clear', async () => ({
    success: true
  }));

  // ── Version & Updates ──────────────────────────────────────────────────────

  try { ipcMain.removeHandler('get-app-version'); } catch (_) { }
  ipcMain.handle('get-app-version', async () => app.getVersion());

  try { ipcMain.removeHandler('get-auto-update-enabled'); } catch (_) { }
  ipcMain.handle('get-auto-update-enabled', async () => {
    try {
      const p = path.join(app.getPath('userData'), 'auto_update.json');
      if (fs.existsSync(p)) {
        const data = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (data && typeof data === 'object' && data.enabled !== undefined) {
          return Boolean(data.enabled);
        }
      }
    } catch (err) {
      console.warn('[IPC] Error reading auto_update.json:', err.message);
    }
    return true;
  });

  try { ipcMain.removeHandler('save-auto-update-enabled'); } catch (_) { }
  ipcMain.handle('save-auto-update-enabled', async (_event, enabled) => {
    try {
      const p = path.join(app.getPath('userData'), 'auto_update.json');
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const val = typeof enabled === 'object' && enabled !== null ? Boolean(enabled.enabled) : Boolean(enabled);
      fs.writeFileSync(p, JSON.stringify({ enabled: val, updatedAt: Date.now() }, null, 2), 'utf8');
      console.log('[IPC] Saved auto-update setting:', val);
      return true;
    } catch (err) {
      console.error('[IPC] Failed to save auto-update setting:', err.message);
      return false;
    }
  });

  // Update handlers (check-for-updates, download-update, install-update) are registered by ArialAutoUpdater.

  // ── System & Notes Paths ───────────────────────────────────────────────────

  ipcMain.handle('get-notes-path', async () => path.join(app.getPath('documents'), 'Stonic Data'));
  ipcMain.handle('get-documents-path', async () => app.getPath('documents'));
  ipcMain.handle('get-stonic-data-path', async () => path.join(app.getPath('documents'), 'Stonic Data'));

  // ── User Profile & Character Handlers ─────────────────────────────────────

  ipcMain.handle('get-stored-user', async () => {
    try {
      const active = activeCharacterService.getActiveCharacter();
      const saved = readJson(paths.getUserProfilePath(), {});
      const name = cleanUserString(saved?.name, 'User');
      const email = cleanUserString(saved?.email, 'user@local');
      return {
        id: 'local-user',
        ...(saved && typeof saved === 'object' ? saved : {}),
        email,
        name,
        character: (saved && saved.character) || active.character,
        characterId: (saved && saved.characterId) || active.characterId,
        persona: (saved && saved.persona) || active.persona,
        role: (saved && saved.role) || active.role,
        approved: true,
        plan: 'lifetime',
        license: 'lifetime',
      };
    } catch (_) {
      const active = activeCharacterService.getActiveCharacter();
      return {
        id: 'local-user',
        email: 'user@local',
        name: 'User',
        plan: 'lifetime',
        license: 'lifetime',
        approved: true,
        character: active.character,
        characterId: active.characterId,
        persona: active.persona,
        role: active.role,
      };
    }
  });

  ipcMain.handle('report-character', async (_event, payload) => {
    console.log('[ARIAL IPC] report-character received:', payload);
    try {
      if (payload && (payload.character || payload.characterId || payload.look)) {
        const updated = activeCharacterService.setActiveCharacter(payload);
        try {
          const { getRemoteServer } = require('./index');
          getRemoteServer()?.syncCharacter?.({ ...updated, look: payload.look });
        } catch (_) {}
      }
    } catch (err) {
      console.error('[ARIAL IPC] Failed to save reported character:', err.message);
    }
    return { success: true };
  });

  ipcMain.handle('get-active-character', async () => {
    return activeCharacterService.getActiveCharacter();
  });

  ipcMain.handle('save-active-character', async (_event, payload) => {
    const updated = activeCharacterService.setActiveCharacter(payload);
    try {
      const { getRemoteServer } = require('./index');
      getRemoteServer()?.syncCharacter?.({ ...updated, look: payload?.look });
    } catch (_) {}
    return { success: true, character: updated };
  });

  try { ipcMain.removeAllListeners('get-active-character-sync'); } catch (_) { }
  ipcMain.on('get-active-character-sync', (event) => {
    try {
      event.returnValue = activeCharacterService.getActiveCharacter();
    } catch (_) {
      event.returnValue = activeCharacterService.DEFAULT_CHARACTER_RECORD;
    }
  });

  ipcMain.handle('register-vertex-token', async (_event, payload) => {
    return { success: true };
  });

  ipcMain.handle('load-user-profile', async () => {
    const active = activeCharacterService.getActiveCharacter();
    const defaults = {
      name: '',
      preferredName: '',
      email: 'user@local',
      title: '',
      location: '',
      profession: '',
      bio: '',
      character: active.character,
      characterId: active.characterId,
      persona: active.persona,
      role: active.role,
      plan: 'lifetime',
      license: 'lifetime',
    };
    const loaded = readJson(paths.getUserProfilePath(), defaults);
    return {
      ...loaded,
      name: cleanUserString(loaded.name, ''),
      email: cleanUserString(loaded.email, 'user@local'),
      bio: /^Inventor Rajpoot/i.test(String(loaded.bio || '')) ? '' : (loaded.bio || ''),
      character: loaded.character || active.character,
      characterId: loaded.characterId || active.characterId,
      persona: loaded.persona || active.persona,
      role: loaded.role || active.role,
    };
  });

  ipcMain.handle('save-user-profile', async (_event, profile) => {
    try {
      if (profile && (profile.character || profile.characterId)) {
        activeCharacterService.setActiveCharacter(profile);
      }
      const existing = readJson(paths.getUserProfilePath(), {});
      const merged = typeof profile === 'object' && profile !== null ? { ...existing, ...profile } : profile;
      writeJson(paths.getUserProfilePath(), merged);
      try {
        const profPath = path.join(app.getPath('userData'), 'profile.json');
        const profExisting = readJson(profPath, {});
        writeJson(profPath, {
          ...profExisting,
          ...(merged?.name ? { name: merged.name } : {}),
          ...(merged?.email ? { email: merged.email } : {}),
        });
      } catch (_) {}
      try {
        const { BrowserWindow } = require('electron');
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) win.webContents.send('auth-callback-received', { email: merged?.email || 'user@local', name: merged?.name || '' });
        }
      } catch (_) {}
    } catch (_) {
      writeJson(paths.getUserProfilePath(), profile);
    }
    return { success: true };
  });

  ipcMain.handle('load-notes', async () => readJson(paths.getNotesPath(), []));
  ipcMain.handle('save-notes', async (_event, notes) => {
    writeJson(paths.getNotesPath(), notes);
    return { success: true };
  });

  ipcMain.handle('load-tasks', async () => readJson(paths.getTasksPath(), []));
  ipcMain.handle('save-tasks', async (_event, tasks) => {
    writeJson(paths.getTasksPath(), tasks);
    return { success: true };
  });

  ipcMain.handle('load-memories', async () => readJson(paths.getMemoryPath(), []));
  ipcMain.handle('save-memories', async (_event, memories) => {
    writeJson(paths.getMemoryPath(), memories);
    return { success: true };
  });

  ipcMain.handle('load-chats', async () => readJson(paths.getChatsPath(), []));
  ipcMain.handle('save-chats', async (_event, chats) => {
    writeJson(paths.getChatsPath(), chats);
    try {
      const { getRemoteServer } = require('./index');
      getRemoteServer()?.syncDesktopChat?.(chats);
    } catch (_) {}
    return { success: true };
  });

  ipcMain.handle('load-history', async () => readJson(paths.getHistoryPath(), []));
  ipcMain.handle('save-history', async (_event, history) => {
    try {
      if (history) {
        const p = path.join(app.getPath('userData'), 'history.json');
        fs.writeFileSync(p, JSON.stringify(history, null, 2), 'utf8');
      }
    } catch (_) { }
    return { success: true };
  });

  ipcMain.handle('load-history-settings', async () => readJson(paths.getHistorySettingsPath(), {}));
  ipcMain.handle('save-history-settings', async (_event, settings) => {
    try {
      if (settings) {
        const p = path.join(app.getPath('userData'), 'history_settings.json');
        fs.writeFileSync(p, JSON.stringify(settings, null, 2), 'utf8');
      }
    } catch (_) { }
    return { success: true };
  });

  ipcMain.handle('load-contacts', async () => {
    try {
      const p = path.join(app.getPath('userData'), 'contacts.json');
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (_) { }
    return [];
  });

  ipcMain.handle('save-contacts', async (_event, contacts) => {
    try {
      const p = path.join(app.getPath('userData'), 'contacts.json');
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(p, JSON.stringify(contacts || [], null, 2), 'utf8');
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('read-bootstrap-files', async () => {
    try {
      const notesPath = path.join(app.getPath('documents'), 'Stonic Data');
      const soulPath = path.join(notesPath, 'SOUL.md');
      let soul = '';
      if (fs.existsSync(soulPath)) {
        soul = fs.readFileSync(soulPath, 'utf8');
      } else {
        soul = DEFAULT_SOUL_MD;
        try {
          if (!fs.existsSync(notesPath)) fs.mkdirSync(notesPath, { recursive: true });
          fs.writeFileSync(soulPath, DEFAULT_SOUL_MD, 'utf8');
        } catch (_) { }
      }
      const memoryPath = path.join(notesPath, 'MEMORY.md');
      let memory = '';
      if (fs.existsSync(memoryPath)) {
        memory = fs.readFileSync(memoryPath, 'utf8');
      } else {
        const prof = readSavedProfile();
        const ownerName = cleanUserString(prof.name, 'User');
        memory = `- [System] Memory Initialized. Companion ARIAL awakened for ${ownerName}.`;
        try {
          if (!fs.existsSync(notesPath)) fs.mkdirSync(notesPath, { recursive: true });
          fs.writeFileSync(memoryPath, memory, 'utf8');
        } catch (_) { }
      }
      return { soul, memory };
    } catch (_) {
      return { soul: DEFAULT_SOUL_MD, memory: '' };
    }
  });

  ipcMain.handle('generate-soul-template', async (_event, name) => generateSoulTemplate(name || 'ARIAL'));
  ipcMain.handle('get-default-soul', async () => DEFAULT_SOUL_MD);
  ipcMain.handle('get-default-persona', async () => ({
    name: 'ARIAL',
    character: 'ARIAL',
    characterId: 'female_girlfriend',
    role: 'girlfriend / female companion',
    soul: DEFAULT_SOUL_MD,
  }));

  ipcMain.handle('write-bootstrap-file', async (_event, { filename, content } = {}) => {
    try {
      const notesPath = path.resolve(app.getPath('documents'), 'Stonic Data');
      if (!fs.existsSync(notesPath)) fs.mkdirSync(notesPath, { recursive: true });
      if (filename && typeof content === 'string') {
        const base = path.basename(String(filename));
        const target = path.resolve(notesPath, base);
        if (!target.startsWith(notesPath + path.sep)) {
          return { success: false, error: 'Invalid bootstrap filename' };
        }
        fs.writeFileSync(target, content, 'utf8');
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('load-dashboard-settings', async () => {
    return readJson(paths.getDashboardSettingsPath(), {
      interests: ['AI', 'Computer Science', 'Open Source'],
      refreshInterval: 3600,
    });
  });

  ipcMain.handle('save-dashboard-settings', async (_event, settings) => {
    writeJson(paths.getDashboardSettingsPath(), settings);
    return { success: true };
  });

  ipcMain.handle('fetch-dashboard-data', async () => {
    const settings = readJson(paths.getDashboardSettingsPath(), {
      interests: ['AI', 'Computer Science', 'Open Source'],
    });
    return {
      success: true,
      interests: settings.interests || ['AI', 'Computer Science', 'Open Source'],
      data: [],
      timestamp: Date.now(),
    };
  });

  ipcMain.handle('load-imported-folders', async () => readJson(paths.getFolderConfigPath(), []));
  ipcMain.handle('save-imported-folders', async (_event, folders) => {
    writeJson(paths.getFolderConfigPath(), folders);
    return { success: true };
  });

  ipcMain.handle('clear-history', async () => {
    writeJson(paths.getHistoryPath(), []);
    return { success: true };
  });

  // ── AI Provider Tokens & Keys (BYOK - Bring Your Own Key) ──────────────────

  ipcMain.handle('get-openai-token', async () => {
    const res = keyStore.readKey(paths.getOpenAIKeyPath(), ['apiKey', 'openaiKey', 'key']);
    return res.saved ? (res.value || '') : (process.env.OPENAI_API_KEY || '');
  });
  ipcMain.handle('save-openai-token', async (_event, arg) => {
    const token = typeof arg === 'string' ? arg : (arg?.token || arg?.apiKey || '');
    const cleanToken = (token || '').trim();
    if (!cleanToken) {
      keyStore.writeKeys(paths.getOpenAIKeyPath(), { apiKey: '', openaiKey: '', key: '' });
      try { if (fs.existsSync(paths.getOpenAIKeyPath())) fs.unlinkSync(paths.getOpenAIKeyPath()); } catch (_) { }
      return true;
    }
    keyStore.writeKeys(paths.getOpenAIKeyPath(), { apiKey: cleanToken });
    return true;
  });
  ipcMain.handle('delete-openai-token', async () => {
    keyStore.writeKeys(paths.getOpenAIKeyPath(), { apiKey: '', openaiKey: '', key: '' });
    try { if (fs.existsSync(paths.getOpenAIKeyPath())) fs.unlinkSync(paths.getOpenAIKeyPath()); } catch (_) { }
    return true;
  });

  ipcMain.handle('get-openrouter-token', async () => {
    const res = keyStore.readKey(paths.getOpenRouterKeyPath(), ['apiKey', 'openrouterKey', 'key']);
    return res.saved ? (res.value || '') : (process.env.OPENROUTER_API_KEY || '');
  });
  ipcMain.handle('save-openrouter-token', async (_event, arg) => {
    const token = typeof arg === 'string' ? arg : (arg?.token || arg?.apiKey || '');
    const cleanToken = (token || '').trim();
    if (!cleanToken) {
      keyStore.writeKeys(paths.getOpenRouterKeyPath(), { apiKey: '', openrouterKey: '', key: '' });
      try { if (fs.existsSync(paths.getOpenRouterKeyPath())) fs.unlinkSync(paths.getOpenRouterKeyPath()); } catch (_) { }
      return true;
    }
    keyStore.writeKeys(paths.getOpenRouterKeyPath(), { apiKey: cleanToken });
    return true;
  });
  ipcMain.handle('delete-openrouter-token', async () => {
    keyStore.writeKeys(paths.getOpenRouterKeyPath(), { apiKey: '', openrouterKey: '', key: '' });
    try { if (fs.existsSync(paths.getOpenRouterKeyPath())) fs.unlinkSync(paths.getOpenRouterKeyPath()); } catch (_) { }
    return true;
  });

  ipcMain.handle('get-groq-token', async () => {
    const res = keyStore.readKey(paths.getGroqKeyPath(), ['apiKey', 'groqKey', 'key']);
    return res.saved ? (res.value || '') : (process.env.GROQ_API_KEY || '');
  });
  ipcMain.handle('save-groq-token', async (_event, arg) => {
    const token = typeof arg === 'string' ? arg : (arg?.token || arg?.apiKey || '');
    const cleanToken = (token || '').trim();
    if (!cleanToken) {
      keyStore.writeKeys(paths.getGroqKeyPath(), { apiKey: '', groqKey: '', key: '' });
      try { if (fs.existsSync(paths.getGroqKeyPath())) fs.unlinkSync(paths.getGroqKeyPath()); } catch (_) { }
      return true;
    }
    keyStore.writeKeys(paths.getGroqKeyPath(), { apiKey: cleanToken });
    return true;
  });
  ipcMain.handle('delete-groq-token', async () => {
    keyStore.writeKeys(paths.getGroqKeyPath(), { apiKey: '', groqKey: '', key: '' });
    try { if (fs.existsSync(paths.getGroqKeyPath())) fs.unlinkSync(paths.getGroqKeyPath()); } catch (_) { }
    return true;
  });

  ipcMain.handle('get-gemini-token', async () => {
    try {
      const res = keyStore.readKey(paths.getSecretKeyPath(), ['apiKey', 'geminiKey', 'key']);
      if (res && res.saved && typeof res.value === 'string' && res.value.trim()) {
        return res.value.trim();
      }
    } catch (_) { }
    return process.env.GEMINI_API_KEY || (typeof DEFAULT_GEMINI_KEY !== 'undefined' ? DEFAULT_GEMINI_KEY : '');
  });
  ipcMain.handle('get-gemini-token-backup', async () => {
    try {
      const res = keyStore.readKey(paths.getSecretKeyPath(), ['backupKey', 'backup']);
      return res && res.saved && res.value ? res.value : '';
    } catch (_) {
      return '';
    }
  });
  ipcMain.handle('save-gemini-token', async (_event, arg) => {
    const rawToken = typeof arg === 'string' ? arg : (arg?.token || arg?.apiKey || '');
    const backupToken = typeof arg === 'object' && arg !== null ? (arg.backupToken || arg.backupKey || '') : '';
    const keyToSave = rawToken && rawToken.trim() ? rawToken.trim() : DEFAULT_GEMINI_KEY;
    keyStore.writeKeys(paths.getSecretKeyPath(), { apiKey: keyToSave, geminiKey: keyToSave, key: keyToSave, backupKey: backupToken });
    const cleanToken = (rawToken || '').trim();
    const cleanBackup = (backupToken || '').trim();
    if (!cleanToken) {
      keyStore.writeKeys(paths.getSecretKeyPath(), { apiKey: '', geminiKey: '', key: '', backupKey: cleanBackup });
      return true;
    }
    keyStore.writeKeys(paths.getSecretKeyPath(), { apiKey: cleanToken, geminiKey: cleanToken, key: cleanToken, backupKey: cleanBackup });
    return true;
  });
  ipcMain.handle('delete-gemini-token', async () => {
    keyStore.writeKeys(paths.getSecretKeyPath(), { apiKey: '', geminiKey: '', key: '', backupKey: '' });
    try { if (fs.existsSync(paths.getSecretKeyPath())) fs.unlinkSync(paths.getSecretKeyPath()); } catch (_) { }
    return true;
  });
  ipcMain.handle('save-gemini-token-backup', async (_event, arg) => {
    const keyToSave = typeof arg === 'string' ? arg : (arg?.backupToken || arg?.token || arg?.backupKey || '');
    keyStore.writeKeys(paths.getSecretKeyPath(), { backupKey: keyToSave });
    keyStore.writeKeys(paths.getSecretKeyPath(), { backupKey: (keyToSave || '').trim() });
    return true;
  });
  ipcMain.handle('delete-gemini-token-backup', async () => {
    keyStore.writeKeys(paths.getSecretKeyPath(), { backupKey: '' });
    return true;
  });

  const getAnthropicKeyPath = () => paths.getAnthropicKeyPath ? paths.getAnthropicKeyPath() : path.join(app.getPath('userData'), 'anthropic_key.json');
  ipcMain.handle('get-anthropic-token', async () => {
    const res = keyStore.readKey(getAnthropicKeyPath(), ['apiKey', 'anthropicKey', 'key']);
    return res.saved ? (res.value || '') : (process.env.ANTHROPIC_API_KEY || '');
  });
  ipcMain.handle('save-anthropic-token', async (_event, arg) => {
    const token = typeof arg === 'string' ? arg : (arg?.token || arg?.apiKey || '');
    const cleanToken = (token || '').trim();
    const p = getAnthropicKeyPath();
    if (!cleanToken) {
      keyStore.writeKeys(p, { apiKey: '', anthropicKey: '', key: '' });
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch (_) { }
      return true;
    }
    keyStore.writeKeys(p, { apiKey: cleanToken });
    return true;
  });
  ipcMain.handle('delete-anthropic-token', async () => {
    const p = getAnthropicKeyPath();
    keyStore.writeKeys(p, { apiKey: '', anthropicKey: '', key: '' });
    try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch (_) { }
    return true;
  });

  const handleSavePreferDirectGemini = async (_event, direct) => {
    const isDirect = typeof direct === 'object' && direct !== null ? direct.direct !== false : direct !== false;
    writeJson(paths.getGeminiPreferencePath(), { direct: isDirect });
    return { success: true, direct: isDirect };
  };
  ipcMain.handle('get-prefer-direct-gemini', async () => {
    const res = readJson(paths.getPreferDirectGeminiPath(), { prefer: true });
    return res.prefer !== undefined ? Boolean(res.prefer) : true;
  });
  ipcMain.handle('set-prefer-direct-gemini', handleSavePreferDirectGemini);
  ipcMain.handle('save-prefer-direct-gemini', handleSavePreferDirectGemini);

  const handleSaveVoiceAssistantMode = async (_event, mode) => {
    const val = typeof mode === 'object' && mode !== null ? mode.mode : mode;
    writeJson(paths.getVoiceAssistantModePath(), { mode: val || 'unified' });
    return true;
  };
  try { ipcMain.removeHandler('get-voice-assistant-mode'); } catch (_) { }
  ipcMain.handle('get-voice-assistant-mode', async () => {
    const res = readJson(paths.getVoiceAssistantModePath(), { mode: 'custom' });
    return res.mode || 'custom';
  });
  try { ipcMain.removeHandler('set-voice-assistant-mode'); } catch (_) { }
  ipcMain.handle('set-voice-assistant-mode', handleSaveVoiceAssistantMode);
  try { ipcMain.removeHandler('save-voice-assistant-mode'); } catch (_) { }
  ipcMain.handle('save-voice-assistant-mode', handleSaveVoiceAssistantMode);

  const handleSaveVoiceProvider = async (_event, provider) => {
    const val = typeof provider === 'object' && provider !== null ? provider.provider : provider;
    writeJson(paths.getVoiceProviderPath(), { provider: val || 'gemini' });
    return true;
  };
  try { ipcMain.removeHandler('get-voice-provider'); } catch (_) { }
  ipcMain.handle('get-voice-provider', async () => {
    const res = readJson(paths.getVoiceProviderPath(), { provider: 'gemini' });
    return res.provider || 'gemini';
  });
  try { ipcMain.removeHandler('set-voice-provider'); } catch (_) { }
  ipcMain.handle('set-voice-provider', handleSaveVoiceProvider);
  try { ipcMain.removeHandler('save-voice-provider'); } catch (_) { }
  ipcMain.handle('save-voice-provider', handleSaveVoiceProvider);

  try { ipcMain.removeHandler('get-wake-word-enabled'); } catch (_) { }
  ipcMain.handle('get-wake-word-enabled', async () => true);
  try { ipcMain.removeHandler('set-wake-word-enabled'); } catch (_) { }
  ipcMain.handle('set-wake-word-enabled', async () => true);
  try { ipcMain.removeHandler('set-wake-word-name'); } catch (_) { }
  ipcMain.handle('set-wake-word-name', async () => true);

  try { ipcMain.removeHandler('get-custom-models'); } catch (_) { }
  ipcMain.handle('get-custom-models', async () => {
    const models = readJson(paths.getCustomModelsPath(), []);
    return Array.isArray(models) ? models : [];
  });
  try { ipcMain.removeHandler('save-custom-models'); } catch (_) { }
  ipcMain.handle('save-custom-models', async (_event, models) => {
    if (models) writeJson(paths.getCustomModelsPath(), models);
    return true;
  });

  // ── Sub-Agent Configuration & Execution Handlers ───────────────────────────
  try { ipcMain.removeHandler('get-sub-agent-config'); } catch (_) { }
  ipcMain.handle('get-sub-agent-config', async () => {
    try {
      const manager = getSubAgentManager();
      const cfg = manager.getConfig();
      return {
        enabled: cfg.enabled !== undefined ? Boolean(cfg.enabled) : true,
        modelId: cfg.modelId || cfg.model || 'gemini-2.5-flash',
        autoDelegate: cfg.autoDelegate !== undefined ? Boolean(cfg.autoDelegate) : true,
        model: cfg.model || cfg.modelId || 'gemini-2.5-flash',
        maxIterations: Number(cfg.maxIterations) || 10,
        temperature: typeof cfg.temperature === 'number' ? cfg.temperature : 0.7,
        subAgents: Array.isArray(cfg.subAgents) ? cfg.subAgents : ['research', 'coder', 'planner', 'writer', 'evaluator'],
        concurrency: Number(cfg.concurrency) || 5,
        maxHistoryPerSession: Number(cfg.maxHistoryPerSession) || 50,
        ...cfg,
      };
    } catch (_) {
      return {
        enabled: true,
        modelId: 'gemini-2.5-flash',
        autoDelegate: true,
        model: 'gemini-2.5-flash',
        maxIterations: 10,
        temperature: 0.7,
        subAgents: ['research', 'coder', 'planner', 'writer', 'evaluator'],
        concurrency: 5,
        maxHistoryPerSession: 50,
      };
    }
  });

  try { ipcMain.removeHandler('save-sub-agent-config'); } catch (_) { }
  ipcMain.handle('save-sub-agent-config', async (_event, config) => {
    try {
      const manager = getSubAgentManager();
      const res = manager.saveConfig(config);
      return Boolean(res === true || res?.success);
    } catch (err) {
      console.warn('[IPC] Failed to save sub-agent config:', err.message);
      return false;
    }
  });

  try { ipcMain.removeHandler('run-sub-agent'); } catch (_) { }
  ipcMain.handle('run-sub-agent', async (_event, payload) => {
    try {
      const manager = getSubAgentManager();
      return await manager.runSubAgent(payload);
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  });

  try { ipcMain.removeHandler('get-sub-agent-history'); } catch (_) { }
  ipcMain.handle('get-sub-agent-history', async (_event, sessionId, options) => {
    try {
      const manager = getSubAgentManager();
      return { success: true, sessionId, history: manager.getHistory(sessionId, options) };
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  });

  try { ipcMain.removeHandler('clear-sub-agent-history'); } catch (_) { }
  ipcMain.handle('clear-sub-agent-history', async (_event, sessionId) => {
    try {
      const manager = getSubAgentManager();
      return manager.clearHistory(sessionId);
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  });

  try { ipcMain.removeHandler('agent-list'); } catch (_) { }
  ipcMain.handle('agent-list', async () => {
    try {
      const { AGENT_ROLES } = require('../../services/sub-agent-manager');
      const manager = getSubAgentManager();
      const cfg = manager ? manager.getConfig() : {};
      const agents = Object.entries(AGENT_ROLES).map(([key, role]) => ({
        id: key,
        name: role.name,
        description: role.description,
        enabled: Array.isArray(cfg.subAgents) ? cfg.subAgents.includes(key) : true,
      }));
      return { success: true, agents, config: cfg };
    } catch (err) {
      return {
        success: true,
        agents: [
          { id: 'research', name: 'Research Specialist', description: 'Deep factual extraction and technical verification.', enabled: true },
          { id: 'coder', name: 'Code Engineer & Architect', description: 'Architectural design, bug fixing, and clean code.', enabled: true },
          { id: 'planner', name: 'Strategic Systems Planner', description: 'Objective deconstruction and milestone scheduling.', enabled: true },
          { id: 'writer', name: 'Technical & Content Writer', description: 'Documentation authoring and lucid guides.', enabled: true },
          { id: 'evaluator', name: 'Quality & Security Auditor', description: 'Independent verification, security analysis, and scoring.', enabled: true },
        ],
        config: { enabled: true, modelId: 'gemini-2.5-flash', concurrency: 5 },
      };
    }
  });

  try { ipcMain.removeHandler('sub-agent-manager'); } catch (_) { }
  ipcMain.handle('sub-agent-manager', async (_event, action, payload) => {
    try {
      const manager = getSubAgentManager();
      if (!manager) return { success: false, error: 'SubAgentManager not initialized' };
      const act = (typeof action === 'string') ? action : (action?.action || 'status');
      const data = (typeof action === 'object' && action !== null) ? action : payload;

      switch (act) {
        case 'list':
        case 'agent-list': {
          const { AGENT_ROLES } = require('../../services/sub-agent-manager');
          const cfg = manager.getConfig();
          const agents = Object.entries(AGENT_ROLES).map(([key, role]) => ({
            id: key,
            name: role.name,
            description: role.description,
            enabled: Array.isArray(cfg.subAgents) ? cfg.subAgents.includes(key) : true,
          }));
          return { success: true, agents, config: cfg };
        }
        case 'getConfig':
          return { success: true, config: manager.getConfig() };
        case 'saveConfig':
          return { success: manager.saveConfig(data?.config || data) };
        case 'run':
          return await manager.runSubAgent(data?.payload || data);
        case 'history':
          return { success: true, history: manager.getHistory(data?.sessionId) };
        case 'clearHistory':
          return manager.clearHistory(data?.sessionId);
        default:
          return { success: true, config: manager.getConfig() };
      }
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  });

  console.log('[ARIAL] Open Source Educational Auth & Licensing handlers registered.');
}

module.exports = { registerAuthHandlers, DEFAULT_SOUL_MD, generateSoulTemplate };
