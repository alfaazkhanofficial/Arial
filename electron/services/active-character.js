'use strict';

const fs = require('fs');
const path = require('path');
let electronApp = null;
try {
  electronApp = require('electron').app;
} catch (_) {}

const KNOWN_CHARACTERS = {
  female_girlfriend: {
    characterId: 'female_girlfriend',
    character: 'ARIAL',
    name: 'ARIAL',
    gender: 'female',
    voiceName: 'Aoede',
    persona: 'ARIAL',
    role: 'girlfriend / female companion',
  },
  female_partner: {
    characterId: 'female_partner',
    character: 'Partner',
    name: 'Partner',
    gender: 'female',
    voiceName: 'Aoede',
    persona: 'Partner',
    role: 'Loyal, caring life partner',
  },
  female_bestie: {
    characterId: 'female_bestie',
    character: 'Best Friend',
    name: 'Best Friend',
    gender: 'female',
    voiceName: 'Aoede',
    persona: 'Best Friend',
    role: 'Curious, funny & honest best friend',
  },
  female_assistant: {
    characterId: 'female_assistant',
    character: 'Assistant',
    name: 'Assistant',
    gender: 'female',
    voiceName: 'Aoede',
    persona: 'Assistant',
    role: 'Sharp, composed executive assistant',
  },
  female_listener: {
    characterId: 'female_listener',
    character: 'Listener',
    name: 'Listener',
    gender: 'female',
    voiceName: 'Aoede',
    persona: 'Listener',
    role: 'Calm, caring, judgement-free listener',
  },
  female_soulmate: {
    characterId: 'female_soulmate',
    character: 'Soulmate',
    name: 'Soulmate',
    gender: 'female',
    voiceName: 'Aoede',
    persona: 'Soulmate',
    role: 'Deep, intuitive soul companion',
  },
  male_jarvis: {
    characterId: 'male_jarvis',
    character: 'Jarvis',
    name: 'Jarvis',
    gender: 'male',
    voiceName: 'Charon',
    persona: 'Jarvis',
    role: 'Composed AI butler with dry wit',
  },
  male_boyfriend: {
    characterId: 'male_boyfriend',
    character: 'Boyfriend',
    name: 'Boyfriend',
    gender: 'male',
    voiceName: 'Charon',
    persona: 'Boyfriend',
    role: 'Protective, charming & romantic',
  },
  male_bro: {
    characterId: 'male_bro',
    character: 'Bro',
    name: 'Bro',
    gender: 'male',
    voiceName: 'Charon',
    persona: 'Bro',
    role: 'Hypeman, loyal friend & reality check',
  },
  male_mentor: {
    characterId: 'male_mentor',
    character: 'Mentor',
    name: 'Mentor',
    gender: 'male',
    voiceName: 'Charon',
    persona: 'Mentor',
    role: 'Wise coach for business & life',
  },
};

const NAME_TO_ID = {
  ania: 'female_girlfriend',
  stonic: 'female_girlfriend',
  arial: 'female_girlfriend',
  girlfriend: 'female_girlfriend',
  partner: 'female_partner',
  bestfriend: 'female_bestie',
  bestie: 'female_bestie',
  assistant: 'female_assistant',
  listener: 'female_listener',
  soulmate: 'female_soulmate',
  jarvis: 'male_jarvis',
  boyfriend: 'male_boyfriend',
  bro: 'male_bro',
  mentor: 'male_mentor',
};

const DEFAULT_CHARACTER_RECORD = KNOWN_CHARACTERS.female_girlfriend;

function getUserDataDir() {
  try {
    if (electronApp && typeof electronApp.getPath === 'function') {
      return electronApp.getPath('userData');
    }
  } catch (_) {}
  const base = process.env.APPDATA || (process.platform === 'darwin'
    ? path.join(process.env.HOME || '', 'Library', 'Application Support')
    : path.join(process.env.HOME || '', '.config'));
  return path.join(base, 'stonic');
}

function getActiveCharacterFilePath() {
  return path.join(getUserDataDir(), 'active_character.json');
}

function getUserProfileFilePath() {
  return path.join(getUserDataDir(), 'user_profile.json');
}

function getProfileFilePath() {
  return path.join(getUserDataDir(), 'profile.json');
}

function getAuthFilePath() {
  return path.join(getUserDataDir(), 'auth.json');
}

function safeReadJson(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (_) {}
  return null;
}

function safeWriteJson(filePath, data) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error(`[ActiveCharacter] Error writing to ${filePath}:`, err.message);
    return false;
  }
}

/**
 * Normalizes any character representation into a complete character record.
 * @param {string|object} input
 * @returns {typeof DEFAULT_CHARACTER_RECORD}
 */
function canonicalize(input) {
  if (!input) return { ...DEFAULT_CHARACTER_RECORD };

  let rawId = '';
  let rawName = '';
  let rawGender = '';
  let rawVoice = '';
  let rawPersona = '';
  let rawRole = '';

  if (typeof input === 'string') {
    const trimmed = input.trim();
    const lower = trimmed.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (KNOWN_CHARACTERS[trimmed]) {
      return { ...KNOWN_CHARACTERS[trimmed] };
    }
    if (NAME_TO_ID[lower]) {
      return { ...KNOWN_CHARACTERS[NAME_TO_ID[lower]] };
    }
    rawId = trimmed;
    rawName = trimmed;
  } else if (typeof input === 'object') {
    rawId = String(input.characterId || input.id || input.character || '').trim();
    rawName = String(input.character || input.name || input.persona || '').trim();
    rawGender = String(input.gender || '').trim().toLowerCase();
    rawVoice = String(input.voiceName || input.voice || '').trim();
    rawPersona = String(input.persona || input.character || input.name || '').trim();
    rawRole = String(input.role || input.tagline || '').trim();
  }

  // Check known characters by rawId
  if (KNOWN_CHARACTERS[rawId]) {
    return { ...KNOWN_CHARACTERS[rawId] };
  }

  // Check by lowercase name/id
  const lowerId = rawId.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (KNOWN_CHARACTERS[lowerId]) {
    return { ...KNOWN_CHARACTERS[lowerId] };
  }
  if (NAME_TO_ID[lowerId]) {
    return { ...KNOWN_CHARACTERS[NAME_TO_ID[lowerId]] };
  }

  const lowerName = rawName.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (NAME_TO_ID[lowerName]) {
    return { ...KNOWN_CHARACTERS[NAME_TO_ID[lowerName]] };
  }

  // If custom or unrecognized character:
  const isMale = rawGender === 'male' || rawId.startsWith('male_') || lowerName.includes('bro') || lowerName.includes('mentor') || lowerName.includes('jarvis');
  const gender = isMale ? 'male' : 'female';
  const voiceName = rawVoice || (isMale ? 'Charon' : 'Aoede');
  const characterId = rawId || (isMale ? 'male_custom' : 'female_custom');
  const character = rawName || (isMale ? 'Custom Male AI' : 'Custom Female AI');

  return {
    characterId,
    character,
    name: character,
    gender,
    voiceName,
    persona: rawPersona || character,
    role: rawRole || (isMale ? 'male companion / assistant' : 'female companion / assistant'),
  };
}

let cachedActiveCharacter = null;

/**
 * Returns the currently active AI / character.
 * Reads active_character.json on disk, with fallbacks to user_profile and profile.
 * @returns {typeof DEFAULT_CHARACTER_RECORD}
 */
function getActiveCharacter() {
  if (cachedActiveCharacter) {
    return cachedActiveCharacter;
  }

  // 1. Check active_character.json
  const activeCharPath = getActiveCharacterFilePath();
  const activeData = safeReadJson(activeCharPath);
  if (activeData && (activeData.characterId || activeData.character)) {
    cachedActiveCharacter = {
      ...canonicalize(activeData),
      updatedAt: activeData.updatedAt || Date.now(),
    };
    return cachedActiveCharacter;
  }

  // 2. Fallback to user_profile.json
  const userProfPath = getUserProfileFilePath();
  const userProfData = safeReadJson(userProfPath);
  if (userProfData && (userProfData.characterId || userProfData.character)) {
    const resolved = canonicalize({
      characterId: userProfData.characterId,
      character: userProfData.character,
      persona: userProfData.persona,
      role: userProfData.role,
    });
    // Persist this fallback to active_character.json
    safeWriteJson(activeCharPath, { ...resolved, updatedAt: Date.now() });
    cachedActiveCharacter = resolved;
    return cachedActiveCharacter;
  }

  // 3. Fallback to profile.json
  const profPath = getProfileFilePath();
  const profData = safeReadJson(profPath);
  if (profData && (profData.characterId || profData.character)) {
    const resolved = canonicalize({
      characterId: profData.characterId,
      character: profData.character,
    });
    safeWriteJson(activeCharPath, { ...resolved, updatedAt: Date.now() });
    cachedActiveCharacter = resolved;
    return cachedActiveCharacter;
  }

  // 4. Fallback to default
  cachedActiveCharacter = { ...DEFAULT_CHARACTER_RECORD, updatedAt: Date.now() };
  safeWriteJson(activeCharPath, cachedActiveCharacter);
  return cachedActiveCharacter;
}

/**
 * Sets and immediately persists the active character to disk across all profile targets.
 * @param {string|object} input
 * @returns {object}
 */
function setActiveCharacter(input) {
  const canonical = canonicalize(input);
  const now = Date.now();
  const payload = {
    ...canonical,
    updatedAt: now,
  };

  cachedActiveCharacter = payload;

  // 1. Save active_character.json
  const activeCharPath = getActiveCharacterFilePath();
  safeWriteJson(activeCharPath, payload);
  console.log(`[ActiveCharacter] Persisted active character: ${payload.character} (${payload.characterId}) to disk.`);

  // 2. Synchronize user_profile.json
  const userProfPath = getUserProfileFilePath();
  const userProf = safeReadJson(userProfPath) || {};
  safeWriteJson(userProfPath, {
    ...userProf,
    character: payload.character,
    characterId: payload.characterId,
    persona: payload.persona,
    role: payload.role,
    updatedAt: now,
  });

  // 3. Synchronize profile.json
  const profPath = getProfileFilePath();
  const prof = safeReadJson(profPath) || {};
  safeWriteJson(profPath, {
    ...prof,
    character: payload.character,
    characterId: payload.characterId,
    updatedAt: now,
  });

  // 4. Synchronize auth.json
  const authPath = getAuthFilePath();
  const auth = safeReadJson(authPath) || {};
  safeWriteJson(authPath, {
    ...auth,
    character: payload.character,
    characterId: payload.characterId,
  });

  // 5. Synchronize voice_beta.json if it exists
  try {
    const voiceBetaPath = path.join(getUserDataDir(), 'voice_beta.json');
    if (fs.existsSync(voiceBetaPath)) {
      const vb = safeReadJson(voiceBetaPath);
      if (vb && typeof vb === 'object') {
        vb.characterId = payload.characterId;
        vb.updatedAt = now;
        safeWriteJson(voiceBetaPath, vb);
      }
    }
  } catch (_) {}

  return payload;
}

module.exports = {
  KNOWN_CHARACTERS,
  NAME_TO_ID,
  DEFAULT_CHARACTER_RECORD,
  canonicalize,
  getActiveCharacter,
  setActiveCharacter,
  getActiveCharacterFilePath,
  getUserDataDir,
};
