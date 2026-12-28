'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app, ipcMain, screen } = require('electron');

const SUPPORTED_LANGUAGES = Object.freeze([
  { code: 'auto', name: 'Auto (Detect language)' },
  { code: 'af', name: 'Afrikaans' },
  { code: 'sq', name: 'Albanian' },
  { code: 'am', name: 'Amharic' },
  { code: 'ar', name: 'Arabic' },
  { code: 'hy', name: 'Armenian' },
  { code: 'az', name: 'Azerbaijani' },
  { code: 'eu', name: 'Basque' },
  { code: 'be', name: 'Belarusian' },
  { code: 'bn', name: 'Bengali' },
  { code: 'bs', name: 'Bosnian' },
  { code: 'bg', name: 'Bulgarian' },
  { code: 'my', name: 'Burmese' },
  { code: 'ca', name: 'Catalan' },
  { code: 'zh', name: 'Chinese (Simplified)' },
  { code: 'zh-TW', name: 'Chinese (Traditional)' },
  { code: 'hr', name: 'Croatian' },
  { code: 'cs', name: 'Czech' },
  { code: 'da', name: 'Danish' },
  { code: 'nl', name: 'Dutch' },
  { code: 'en', name: 'English' },
  { code: 'et', name: 'Estonian' },
  { code: 'fil', name: 'Filipino' },
  { code: 'fi', name: 'Finnish' },
  { code: 'fr', name: 'French' },
  { code: 'gl', name: 'Galician' },
  { code: 'ka', name: 'Georgian' },
  { code: 'de', name: 'German' },
  { code: 'el', name: 'Greek' },
  { code: 'gu', name: 'Gujarati' },
  { code: 'he', name: 'Hebrew' },
  { code: 'hi', name: 'Hindi' },
  { code: 'hu', name: 'Hungarian' },
  { code: 'is', name: 'Icelandic' },
  { code: 'id', name: 'Indonesian' },
  { code: 'ga', name: 'Irish' },
  { code: 'it', name: 'Italian' },
  { code: 'ja', name: 'Japanese' },
  { code: 'kn', name: 'Kannada' },
  { code: 'kk', name: 'Kazakh' },
  { code: 'km', name: 'Khmer' },
  { code: 'ko', name: 'Korean' },
  { code: 'ky', name: 'Kyrgyz' },
  { code: 'lo', name: 'Lao' },
  { code: 'lv', name: 'Latvian' },
  { code: 'lt', name: 'Lithuanian' },
  { code: 'mk', name: 'Macedonian' },
  { code: 'ms', name: 'Malay' },
  { code: 'ml', name: 'Malayalam' },
  { code: 'mt', name: 'Maltese' },
  { code: 'mr', name: 'Marathi' },
  { code: 'mn', name: 'Mongolian' },
  { code: 'ne', name: 'Nepali' },
  { code: 'no', name: 'Norwegian' },
  { code: 'or', name: 'Odia' },
  { code: 'ps', name: 'Pashto' },
  { code: 'fa', name: 'Persian' },
  { code: 'pl', name: 'Polish' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'pa', name: 'Punjabi' },
  { code: 'ro', name: 'Romanian' },
  { code: 'ru', name: 'Russian' },
  { code: 'sr', name: 'Serbian' },
  { code: 'si', name: 'Sinhala' },
  { code: 'sk', name: 'Slovak' },
  { code: 'sl', name: 'Slovenian' },
  { code: 'so', name: 'Somali' },
  { code: 'es', name: 'Spanish' },
  { code: 'sw', name: 'Swahili' },
  { code: 'sv', name: 'Swedish' },
  { code: 'ta', name: 'Tamil' },
  { code: 'te', name: 'Telugu' },
  { code: 'th', name: 'Thai' },
  { code: 'tr', name: 'Turkish' },
  { code: 'uk', name: 'Ukrainian' },
  { code: 'ur', name: 'Urdu' },
  { code: 'uz', name: 'Uzbek' },
  { code: 'vi', name: 'Vietnamese' },
  { code: 'cy', name: 'Welsh' },
]);

const DEFAULT_PREFS = Object.freeze({
  language: 'auto',
  thinkDeeper: false,
  noiseResilient: true,
  voiceRecognitionEnabled: false,
  enrolledVoiceProfile: null,
  selectedMicId: 'default',
  selectedSpeakerId: 'default',
  startWithWindows: false,
  preferredMonitorId: 'auto',
});

function getPrefsPath(userDataDir) {
  return path.join(userDataDir || app.getPath('userData'), 'arial_v3128_prefs.json');
}

function readV3128Prefs(userDataDir) {
  try {
    const p = getPrefsPath(userDataDir);
    if (!fs.existsSync(p)) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writeV3128Prefs(next, userDataDir) {
  const merged = { ...DEFAULT_PREFS, ...readV3128Prefs(userDataDir), ...(next || {}) };
  const p = getPrefsPath(userDataDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

function getVisualMemoriesDir(userDataDir) {
  return path.join(userDataDir || app.getPath('userData'), 'visual_memories');
}

function readVisualMemories(userDataDir) {
  try {
    const idx = path.join(getVisualMemoriesDir(userDataDir), 'index.json');
    if (!fs.existsSync(idx)) return [];
    const parsed = JSON.parse(fs.readFileSync(idx, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeVisualMemories(list, userDataDir) {
  const dir = getVisualMemoriesDir(userDataDir);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(list, null, 2), 'utf8');
}

function registerV3128Handlers() {
  const handle = (channel, fn) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, fn);
  };

  handle('arial:v3128-get-prefs', async () => {
    const prefs = readV3128Prefs();
    let openAtLogin = prefs.startWithWindows;
    try {
      openAtLogin = Boolean(app.getLoginItemSettings().openAtLogin);
    } catch {}
    return {
      ok: true,
      prefs: { ...prefs, startWithWindows: openAtLogin },
      languages: SUPPORTED_LANGUAGES,
    };
  });

  handle('arial:v3128-save-prefs', async (_ev, patch = {}) => {
    const updated = writeV3128Prefs(patch);
    if (Object.prototype.hasOwnProperty.call(patch || {}, 'startWithWindows')) {
      try {
        app.setLoginItemSettings({
          openAtLogin: Boolean(patch.startWithWindows),
          args: ['--startup'],
        });
      } catch {}
    }
    return { ok: true, prefs: updated };
  });

  handle('arial:v3128-list-displays', async () => {
    try {
      const displays = screen.getAllDisplays();
      const cursor = screen.getCursorScreenPoint();
      const active = screen.getDisplayNearestPoint(cursor);
      return {
        ok: true,
        activeId: String(active?.id || ''),
        displays: displays.map((d, idx) => ({
          id: String(d.id),
          label: `Monitor ${idx + 1} (${d.bounds.width}×${d.bounds.height})${d.id === screen.getPrimaryDisplay().id ? ' · Primary' : ''}`,
          bounds: d.bounds,
          scaleFactor: d.scaleFactor,
          primary: d.id === screen.getPrimaryDisplay().id,
        })),
      };
    } catch {
      return { ok: false, displays: [], activeId: '' };
    }
  });

  handle('arial:v3128-chat-search', async (_ev, { query = '' } = {}) => {
    const q = String(query || '').trim().toLowerCase();
    const chatsPath = path.join(app.getPath('userData'), 'chats.json');
    try {
      if (!fs.existsSync(chatsPath)) return { ok: true, matches: [] };
      const chats = JSON.parse(fs.readFileSync(chatsPath, 'utf8'));
      const matches = [];
      for (const conv of Array.isArray(chats) ? chats : []) {
        for (const msg of Array.isArray(conv.messages) ? conv.messages : []) {
          const text = String(msg.text || '');
          if (!q || text.toLowerCase().includes(q)) {
            matches.push({
              conversationId: conv.id,
              title: conv.title || 'Chat',
              role: msg.role,
              text: text.slice(0, 240),
              ts: msg.ts || conv.updatedAt || 0,
            });
          }
          if (matches.length >= 40) break;
        }
        if (matches.length >= 40) break;
      }
      return { ok: true, matches };
    } catch {
      return { ok: true, matches: [] };
    }
  });

  handle('arial:v3128-chat-delete-all', async () => {
    const chatsPath = path.join(app.getPath('userData'), 'chats.json');
    try {
      fs.mkdirSync(path.dirname(chatsPath), { recursive: true });
      fs.writeFileSync(chatsPath, '[]', 'utf8');
      return { ok: true, memoriesPreserved: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to clear chat history' };
    }
  });

  handle('arial:v3128-visual-memories-list', async () => {
    const dir = getVisualMemoriesDir();
    const items = readVisualMemories().map((item) => {
      let dataUrl = '';
      try {
        const imgPath = path.join(dir, item.fileName || '');
        if (item.fileName && fs.existsSync(imgPath)) {
          dataUrl = `data:${item.mimeType || 'image/png'};base64,${fs.readFileSync(imgPath).toString('base64')}`;
        }
      } catch {}
      return { ...item, dataUrl };
    });
    return { ok: true, items };
  });

  handle('arial:v3128-visual-memories-add', async (_ev, { title = '', story = '', imageBase64 = '', mimeType = 'image/png' } = {}) => {
    const cleanTitle = String(title || '').trim() || 'Visual Memory';
    const cleanStory = String(story || '').trim();
    const id = crypto.randomUUID();
    const ext = /jpe?g/i.test(mimeType) ? 'jpg' : /webp/i.test(mimeType) ? 'webp' : 'png';
    const fileName = `${id}.${ext}`;
    const dir = getVisualMemoriesDir();
    fs.mkdirSync(dir, { recursive: true });
    if (imageBase64) {
      const raw = String(imageBase64).replace(/^data:[^;]+;base64,/, '');
      fs.writeFileSync(path.join(dir, fileName), Buffer.from(raw, 'base64'));
    }
    const items = readVisualMemories();
    const entry = { id, title: cleanTitle, story: cleanStory, fileName: imageBase64 ? fileName : '', mimeType, createdAt: Date.now() };
    items.unshift(entry);
    writeVisualMemories(items);
    return { ok: true, item: entry };
  });

  handle('arial:v3128-visual-memories-delete', async (_ev, { id = '' } = {}) => {
    const dir = getVisualMemoriesDir();
    const items = readVisualMemories();
    const target = items.find((i) => i.id === id);
    if (target?.fileName) {
      try { fs.unlinkSync(path.join(dir, target.fileName)); } catch {}
    }
    writeVisualMemories(items.filter((i) => i.id !== id));
    return { ok: true };
  });
}

module.exports = {
  SUPPORTED_LANGUAGES,
  readV3128Prefs,
  writeV3128Prefs,
  registerV3128Handlers,
};
