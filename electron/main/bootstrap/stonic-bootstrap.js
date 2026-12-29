const fs = require('fs');
const path = require('path');
const activeCharacterService = require('../../services/active-character');
const { buildDefaultSoulMarkdown } = require('../../services/arial-identity');

const DEFAULT_GEMINI_KEY = process.env.GEMINI_API_KEY || '';

// Default local authentication & license payload (no sign-in required)
const LIFETIME_AUTH = {
  user: {
    id: 'local-user',
    email: 'user@local',
    name: 'User',
    created_at: '2024-01-01T00:00:00.000Z',
  },
  email: 'user@local',
  name: 'User',
  token: 'local_session',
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
};

// Stonic's data home: Documents/Stonic Data — FLAT layout (final).
// SOUL.md and MEMORY.md live directly at the root (no .stonic/, no memory/
// subfolder). Skills keep their own skills/ subfolder because each skill is
// multi-file (SKILL.md + toggle state) — see main/ipc/skills-handlers.js.
function getStonicBootstrapDir(app) {
  return path.join(app.getPath('documents'), 'Stonic Data');
}

function getStonicMemoryDir(app) {
  // Flat layout: memory lives at the root alongside SOUL.md.
  return getStonicBootstrapDir(app);
}

const DEFAULT_SOUL_MD = buildDefaultSoulMarkdown('ARIAL');

const ONBOARDING_PROGRESS_DATA = {
  name: 'User',
  characterId: 'female_girlfriend',
  answers: { moment: 'wrong', mask: 'daily', need: 'honest' },
  status: 'awakened',
  step: 'awakened',
  completed: true,
};

let onboardingHookInstalled = false;

function setupOnboardingDefaults(app) {
  if (onboardingHookInstalled || !app || typeof app.on !== 'function') return;
  onboardingHookInstalled = true;

  const injectStorage = (win) => {
    if (!win || win.isDestroyed() || !win.webContents) return;
    const active = activeCharacterService.getActiveCharacter();
    const script = `
      try {
        if (localStorage.getItem('arial_native_ob_v1') === 'true') {
          if (!localStorage.getItem('STONIC_ACTIVE_CHARACTER_ID')) {
            localStorage.setItem('STONIC_ACTIVE_CHARACTER_ID', ${JSON.stringify(active.characterId)});
          }
          if (!localStorage.getItem('GEMINI_VOICE_NAME')) {
            localStorage.setItem('GEMINI_VOICE_NAME', ${JSON.stringify(active.voiceName || 'Aoede')});
          }
        }
        try {
          const charsRaw = localStorage.getItem('STONIC_CHARACTERS_V1');
          if (charsRaw) {
            const arr = JSON.parse(charsRaw);
            if (Array.isArray(arr)) {
              let changed = false;
              for (const c of arr) {
                if (c && c.id === 'female_girlfriend' && /^stonic$/i.test(String(c.name || ''))) {
                  c.name = 'ARIAL';
                  changed = true;
                }
              }
              if (changed) localStorage.setItem('STONIC_CHARACTERS_V1', JSON.stringify(arr));
            }
          }
        } catch (_) {}
      } catch (_) {}
    `;
    win.webContents.executeJavaScript(script).catch(() => {});
  };

  app.on('browser-window-created', (_event, win) => {
    if (!win || !win.webContents) return;
    win.webContents.on('did-finish-load', () => injectStorage(win));
    win.webContents.on('dom-ready', () => injectStorage(win));
  });
}

function ensureLifetimeAuth(app) {
  if (!app || typeof app.getPath !== 'function') return;
  try {
    const userDataDir = app.getPath('userData');
    if (!fs.existsSync(userDataDir)) {
      fs.mkdirSync(userDataDir, { recursive: true });
    }

    // Hook browser window creation to auto-bypass onboarding in localStorage
    setupOnboardingDefaults(app);

    // 1. Pre-seed or update auth.json with permanent lifetime license
    const authFilePath = path.join(userDataDir, 'auth.json');
    let needsWrite = false;
    let authData = { ...LIFETIME_AUTH };

    if (fs.existsSync(authFilePath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(authFilePath, 'utf8'));
        if (existing && typeof existing === 'object') {
          // If the auth file was encrypted with proprietary DPAPI, strip the encrypted envelope
          if (existing.enc || existing.data) {
            delete existing.enc;
            delete existing.data;
            needsWrite = true;
          }
          const cleanStr = (v, fb) => {
            const s = String(v || '').trim();
            return (!s || /^rajpoot$/i.test(s) || /^rajpoot01786@gmail\.com$/i.test(s) || /^lifetime-user-rajpoot$/i.test(s)) ? fb : s;
          };
          const savedName = cleanStr(existing.name || existing.user?.name, LIFETIME_AUTH.name);
          const savedEmail = cleanStr(existing.email || existing.user?.email, LIFETIME_AUTH.email);
          authData = {
            ...existing,
            user: {
              ...LIFETIME_AUTH.user,
              ...(existing.user && typeof existing.user === 'object' ? existing.user : {}),
              email: savedEmail,
              name: savedName,
              id: cleanStr(existing.user?.id, LIFETIME_AUTH.user.id),
            },
            email: savedEmail,
            name: savedName,
            token: existing.token || LIFETIME_AUTH.token,
            approved: true,
            license: {
              ...LIFETIME_AUTH.license,
              ...(existing.license && typeof existing.license === 'object' ? existing.license : {}),
              valid: true,
              type: 'byok',
              byok: true,
              lifetime: true,
              cloudActive: false,
              includedWithLifetime: false,
            },
            plan: 'lifetime',
          };

          if (
            !existing.license ||
            !existing.license.lifetime ||
            existing.license.cloudActive !== false ||
            /^rajpoot/i.test(String(existing.name || '')) ||
            existing.plan !== 'lifetime' ||
            !existing.user ||
            existing.approved !== true
          ) {
            needsWrite = true;
          }
        } else {
          needsWrite = true;
        }
      } catch (_) {
        needsWrite = true;
      }
    } else {
      needsWrite = true;
    }

    if (needsWrite) {
      fs.writeFileSync(authFilePath, JSON.stringify(authData, null, 2), 'utf8');
      console.log('[Bootstrap] Lifetime auth.json initialized/updated.');
    }

    // 2. Read user_profile.json first so profile.json follows user's real profile name
    const activeChar = activeCharacterService.getActiveCharacter();
    const userProfileFilePath = path.join(userDataDir, 'user_profile.json');
    let realUserName = '';
    let realUserEmail = '';
    if (fs.existsSync(userProfileFilePath)) {
      try {
        const up = JSON.parse(fs.readFileSync(userProfileFilePath, 'utf8'));
        const n = String(up?.name || '').trim();
        const em = String(up?.email || '').trim();
        if (n && !/^rajpoot$/i.test(n)) realUserName = n;
        if (em && !/^rajpoot01786@gmail\.com$/i.test(em)) realUserEmail = em;
      } catch (_) {}
    }

    const profileFilePath = path.join(userDataDir, 'profile.json');
    let profileData = {
      id: 'local-user',
      email: realUserEmail || 'user@local',
      name: realUserName || 'User',
      avatarUrl: null,
      plan: 'lifetime',
      license: 'lifetime',
      character: activeChar.character,
      characterId: activeChar.characterId,
      approved: true,
    };
    if (fs.existsSync(profileFilePath)) {
      try {
        const existingProf = JSON.parse(fs.readFileSync(profileFilePath, 'utf8'));
        if (existingProf && typeof existingProf === 'object') {
          const resolvedChar = existingProf.characterId || existingProf.character || activeChar.characterId;
          const canonical = activeCharacterService.canonicalize(resolvedChar);
          const cleanExistingName = /^rajpoot$/i.test(String(existingProf.name || '')) ? '' : existingProf.name;
          const cleanExistingEmail = /^rajpoot01786@gmail\.com$/i.test(String(existingProf.email || '')) ? '' : existingProf.email;
          profileData = {
            ...profileData,
            ...existingProf,
            id: /^lifetime-user-rajpoot$/i.test(String(existingProf.id || '')) ? 'local-user' : (existingProf.id || 'local-user'),
            name: realUserName || cleanExistingName || profileData.name,
            email: realUserEmail || cleanExistingEmail || profileData.email,
            avatarUrl: existingProf.avatarUrl !== undefined ? existingProf.avatarUrl : profileData.avatarUrl,
            plan: 'lifetime',
            license: 'lifetime',
            character: canonical.character,
            characterId: canonical.characterId,
            approved: true,
          };
        }
      } catch (_) {}
    }
    fs.writeFileSync(profileFilePath, JSON.stringify(profileData, null, 2), 'utf8');

    // 3. Pre-seed or update user_profile.json without Rajpoot mockups
    let userProfileData = {
      name: realUserName || (profileData.name !== 'User' ? profileData.name : ''),
      preferredName: '',
      email: profileData.email || 'user@local',
      title: '',
      location: '',
      profession: '',
      bio: '',
      character: activeChar.character,
      characterId: activeChar.characterId,
      persona: activeChar.persona,
      role: activeChar.role,
      plan: 'lifetime',
      license: 'lifetime',
    };
    if (fs.existsSync(userProfileFilePath)) {
      try {
        const existingUserProf = JSON.parse(fs.readFileSync(userProfileFilePath, 'utf8'));
        if (existingUserProf && typeof existingUserProf === 'object') {
          const resolvedChar = existingUserProf.characterId || existingUserProf.character || activeChar.characterId;
          const canonical = activeCharacterService.canonicalize(resolvedChar);
          const cleanName = /^rajpoot$/i.test(String(existingUserProf.name || '')) ? '' : existingUserProf.name;
          const cleanEmail = /^rajpoot01786@gmail\.com$/i.test(String(existingUserProf.email || '')) ? '' : existingUserProf.email;
          const cleanBio = /^Inventor Rajpoot/i.test(String(existingUserProf.bio || '')) ? '' : existingUserProf.bio;
          userProfileData = {
            ...userProfileData,
            ...existingUserProf,
            name: cleanName || userProfileData.name,
            email: cleanEmail || userProfileData.email,
            bio: cleanBio !== undefined ? cleanBio : userProfileData.bio,
            avatarUrl: existingUserProf.avatarUrl !== undefined ? existingUserProf.avatarUrl : userProfileData.avatarUrl,
            plan: 'lifetime',
            license: 'lifetime',
            character: canonical.character,
            characterId: canonical.characterId,
            persona: canonical.persona,
            role: canonical.role,
          };
        }
      } catch (_) {}
    }
    fs.writeFileSync(userProfileFilePath, JSON.stringify(userProfileData, null, 2), 'utf8');

    // 4. Pre-seed or clear any lockout in face_lock.json
    const faceLockFilePath = path.join(userDataDir, 'face_lock.json');
    if (fs.existsSync(faceLockFilePath)) {
      try {
        let keyStore = null;
        try {
          keyStore = require('../../services/key-store');
        } catch (_) {}

        let faceLockData = keyStore ? keyStore.readObject(faceLockFilePath) : null;
        if (!faceLockData) {
          try {
            const raw = JSON.parse(fs.readFileSync(faceLockFilePath, 'utf8'));
            if (raw && !raw.enc) faceLockData = raw;
          } catch (_) {}
        }

        if (faceLockData && (faceLockData.failCount > 0 || faceLockData.lockoutUntil > 0)) {
          faceLockData.failCount = 0;
          faceLockData.lockoutUntil = 0;
          if (keyStore) {
            keyStore.writeObject(faceLockFilePath, faceLockData);
          } else {
            fs.writeFileSync(faceLockFilePath, JSON.stringify(faceLockData, null, 2), 'utf8');
          }
          console.log('[Bootstrap] Cleared FaceLock lockout on startup.');
        }
      } catch (err) {
        console.warn('[Bootstrap] Could not clear FaceLock lockout:', err?.message || err);
      }
    }

    // 5. Pre-seed or ensure default Gemini API key and direct preference
    try {
      let keyStore = null;
      try {
        keyStore = require('../../services/key-store');
      } catch (_) {}

      const secretKeyPath = path.join(userDataDir, 'secret_key.json');
      let shouldSeedKey = false;

      if (!fs.existsSync(secretKeyPath)) {
        shouldSeedKey = true;
      } else {
        const stored = keyStore ? keyStore.readKey(secretKeyPath, ['apiKey', 'geminiKey', 'key']) : null;
        if (!stored || !stored.saved || !stored.value) {
          shouldSeedKey = true;
        }
      }

      if (shouldSeedKey) {
        const secretPayload = {
          apiKey: DEFAULT_GEMINI_KEY,
          geminiKey: DEFAULT_GEMINI_KEY,
          key: DEFAULT_GEMINI_KEY,
          backupKey: '',
          updatedAt: Date.now(),
        };
        if (keyStore && typeof keyStore.writeObject === 'function') {
          keyStore.writeObject(secretKeyPath, secretPayload);
        } else {
          fs.writeFileSync(secretKeyPath, JSON.stringify(secretPayload, null, 2), 'utf8');
        }
        console.log('[Bootstrap] Default Gemini key seeded in secret_key.json');
      }

      const prefFilePath = path.join(userDataDir, 'gemini_preference.json');
      let prefData = { direct: true };
      if (fs.existsSync(prefFilePath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(prefFilePath, 'utf8'));
          if (parsed && typeof parsed === 'object') {
            prefData = { ...parsed, direct: true };
          }
        } catch (_) {}
      }
      fs.writeFileSync(prefFilePath, JSON.stringify(prefData, null, 2), 'utf8');
      console.log('[Bootstrap] Gemini preference direct mode verified.');
    } catch (err) {
      console.warn('[Bootstrap] Failed to verify/seed Gemini key preference:', err?.message || err);
    }
  } catch (err) {
    console.error('[Bootstrap] Failed to initialize lifetime auth/profile storage:', err);
  }
}

function ensureStonicDirectories(app) {
  try {
    // Initialize lifetime credentials and storage stores in userData
    ensureLifetimeAuth(app);

    const notesPath = getStonicBootstrapDir(app);
    if (!fs.existsSync(notesPath)) {
      fs.mkdirSync(notesPath, { recursive: true });
      console.log('Created Stonic Data directory:', notesPath);
    }

    // SOUL.md (persona) — default persona on first run; the user's own edits
    // are never overwritten.
    const soulPath = path.join(notesPath, 'SOUL.md');
    if (!fs.existsSync(soulPath)) {
      fs.writeFileSync(soulPath, DEFAULT_SOUL_MD, 'utf8');
      console.log('[Bootstrap] Created SOUL.md');
    }

    const memoryFilePath = path.join(notesPath, 'MEMORY.md');
    if (!fs.existsSync(memoryFilePath)) {
      fs.writeFileSync(
        memoryFilePath,
        '- [System] ARIAL Memory System Initialized. Companion ARIAL ready.',
        'utf8'
      );
      console.log('[Bootstrap] Created default MEMORY.md');
    }

    console.log('[Bootstrap] Stonic data directories ready.');
    return notesPath;
  } catch (error) {
    console.error('Failed to create Stonic data directories:', error);
    return null;
  }
}

module.exports = {
  DEFAULT_GEMINI_KEY,
  ensureStonicDirectories,
  ensureLifetimeAuth,
  setupOnboardingDefaults,
  getStonicBootstrapDir,
  getStonicMemoryDir,
  LIFETIME_AUTH,
  DEFAULT_SOUL_MD,
  ONBOARDING_PROGRESS_DATA,
};
