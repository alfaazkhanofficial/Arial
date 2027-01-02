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
  const dir = getVisualMemoriesDir(userDataDir);
  const resolvedUserData = userDataDir || (typeof app?.getPath === 'function' ? app.getPath('userData') : path.dirname(dir));
  const legacyItems = (() => {
    try {
      const idx = path.join(dir, 'index.json');
      if (!fs.existsSync(idx)) return [];
      const parsed = JSON.parse(fs.readFileSync(idx, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();

  let photoMemItems = [];
  try {
    const { PhotoMemory } = require('../../services/visual-memory/photos');
    const pm = new PhotoMemory({ memoriesDir: path.join(resolvedUserData, 'memories') });
    photoMemItems = pm.list().map((item) => ({
      id: item.id,
      rel: item.rel,
      imagePath: item.imagePath,
      fileName: item.fileName,
      title: item.title,
      description: item.description,
      body: item.body,
      story: item.story,
      people: item.people,
      tags: item.tags,
      source: item.source,
      mimeType: item.mimeType,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }));
  } catch {}

  const seenIds = new Set(photoMemItems.map((i) => i.id));
  return [...photoMemItems, ...legacyItems.filter((i) => i && !seenIds.has(i.id))];
}

function writeVisualMemories(list, userDataDir) {
  const dir = getVisualMemoriesDir(userDataDir);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(list, null, 2), 'utf8');
}

const { cosineSimilarity } = require('../../services/voice-id');
const { pcmOf, getVoiceIdService: getFallbackVoiceIdService } = require('./voice-id-handlers');

function registerV3128Handlers({ getVoiceIdService } = {}) {
  const resolveVoiceId = () => (typeof getVoiceIdService === 'function' && getVoiceIdService()) || getFallbackVoiceIdService();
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
    const chatsPath = path.join(app.getPath('userData'), 'chats.json');
    const jsonMatches = searchChatHistory(chatsPath, query);
    let ftsMatches = [];
    try {
      const { ensureServices } = require('./chat-handlers');
      const res = await ensureServices().chatIndex.search({ query, limit: 12 });
      if (res?.ok && Array.isArray(res.matches)) {
        ftsMatches = res.matches.map((m) => ({
          chatId: m.chatId,
          title: m.chatId,
          snippet: m.snippet || m.text || '',
          stamp: m.stamp || '',
          at: m.at || 0,
          via: res.via || 'words',
        }));
      }
    } catch {}
    const seen = new Set(ftsMatches.map((m) => `${m.chatId}::${String(m.snippet).slice(0, 60)}`));
    const merged = [...ftsMatches];
    for (const jm of jsonMatches) {
      const key = `${jm.chatId || jm.id}::${String(jm.snippet || '').slice(0, 60)}`;
      if (!seen.has(key)) merged.push(jm);
    }
    return { ok: true, matches: merged };
  });

  handle('arial:v3128-chat-delete-all', async () => {
    const chatsPath = path.join(app.getPath('userData'), 'chats.json');
    try {
      try {
        const { ensureServices } = require('./chat-handlers');
        await ensureServices().chatIndex.clearAll({});
      } catch {}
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

  handle('arial:v3128-visual-memories-search', async (_ev, { query = '', tag = '' } = {}) => {
    return { ok: true, items: searchVisualMemories(app.getPath('userData'), query, tag) };
  });

  handle('arial:v3128-visual-memories-add', async (_ev, { title = '', story = '', description = '', tags = [], source = 'desktop', metadata = {}, imageBase64 = '', mimeType = 'image/png' } = {}) => {
    const cleanTitle = String(title || '').trim() || 'Visual Memory';
    const cleanStory = String(description || story || '').trim();
    const cleanTags = Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean) : [];
    const id = crypto.randomUUID();
    const ext = /jpe?g/i.test(mimeType) ? 'jpg' : /webp/i.test(mimeType) ? 'webp' : 'png';
    const fileName = `${id}.${ext}`;
    const dir = getVisualMemoriesDir();
    fs.mkdirSync(dir, { recursive: true });
    if (imageBase64) {
      const raw = String(imageBase64).replace(/^data:[^;]+;base64,/, '');
      fs.writeFileSync(path.join(dir, fileName), Buffer.from(raw, 'base64'));
    }
    const nowIso = new Date().toISOString();
    const items = readVisualMemories();
    const entry = {
      id,
      imagePath: imageBase64 ? path.join(dir, fileName) : '',
      fileName: imageBase64 ? fileName : '',
      title: cleanTitle,
      description: cleanStory,
      story: cleanStory,
      tags: cleanTags,
      source: ['desktop', 'remote', 'camera', 'import'].includes(source) ? source : 'desktop',
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      mimeType,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    items.unshift(entry);
    writeVisualMemories(items);
    return { ok: true, item: entry };
  });

  handle('arial:v3128-visual-memories-update', async (_ev, { id = '', title, description, story, tags } = {}) => {
    const items = readVisualMemories();
    const idx = items.findIndex((i) => i.id === id);
    if (idx < 0) return { ok: false, error: 'not_found' };
    const cur = items[idx];
    const next = {
      ...cur,
      title: title !== undefined ? String(title).trim() || cur.title : cur.title,
      description: (description !== undefined || story !== undefined) ? String(description ?? story).trim() : (cur.description || cur.story || ''),
      story: (description !== undefined || story !== undefined) ? String(description ?? story).trim() : (cur.story || cur.description || ''),
      tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean) : (cur.tags || []),
      updatedAt: new Date().toISOString(),
    };
    items[idx] = next;
    writeVisualMemories(items);
    return { ok: true, item: next };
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

  handle('arial:v3128-verify-speaker', async (_ev, { pcm, embedding, vector, rate = 16000 } = {}) => {
    const svc = resolveVoiceId();
    const engine = svc?.forEngine?.('');
    const people = Array.isArray(engine?.people) ? engine.people : [];
    const owner = people.find((p) => p.id === 'owner') || people[0];
    if (!owner || !Array.isArray(owner.templates) || owner.templates.length === 0) {
      return { ok: true, recognized: false, state: 'unknown', confidence: 0, reason: 'not_enrolled' };
    }
    let vec = Array.isArray(embedding) ? embedding : (Array.isArray(vector) ? vector : null);
    if (!vec && pcm) {
      const buf = pcmOf(pcm);
      if (buf && typeof svc?.embedAudio === 'function') {
        const res = await svc.embedAudio(buf, Number(rate) || 16000);
        if (!res?.ok) {
          return { ok: false, recognized: false, state: 'unknown', confidence: 0, reason: res?.reason || 'unavailable' };
        }
        vec = res.vector;
      }
    }
    if (!Array.isArray(vec) || vec.length !== 256) {
      return { ok: true, recognized: false, state: 'unknown', confidence: 0, reason: 'no_audio' };
    }
    return { ok: true, ...verifySpeakerSample({ enrolledProfile: { templates: owner.templates }, embedding: vec }) };
  });

  handle('arial:v3128-delete-voice-profile', async () => {
    const updated = writeV3128Prefs({ voiceRecognitionEnabled: false, enrolledVoiceProfile: null });
    try { await resolveVoiceId()?.forget?.('owner'); } catch {}
    return { ok: true, prefs: updated };
  });
}

function searchChatHistory(chatsPath, query = '') {
  const q = String(query || '').trim().toLowerCase();
  try {
    if (!chatsPath || !fs.existsSync(chatsPath)) return [];
    const chats = JSON.parse(fs.readFileSync(chatsPath, 'utf8'));
    const matches = [];
    for (const conv of Array.isArray(chats) ? chats : []) {
      for (const msg of Array.isArray(conv.messages) ? conv.messages : []) {
        const text = String(msg.text || '');
        if (!q || text.toLowerCase().includes(q)) {
          matches.push({
            id: msg.id || '',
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
    return matches;
  } catch {
    return [];
  }
}

function searchVisualMemories(userDataDir, query = '', tag = '') {
  const q = String(query || '').trim().toLowerCase();
  const t = String(tag || '').trim().toLowerCase();
  return readVisualMemories(userDataDir).filter((item) => {
    const hay = `${item.title || ''} ${item.description || item.story || ''} ${(item.tags || []).join(' ')} ${item.createdAt || ''}`.toLowerCase();
    const matchQ = !q || hay.includes(q);
    const matchT = !t || (item.tags || []).some((x) => String(x).toLowerCase() === t);
    return matchQ && matchT;
  });
}

function verifySpeakerSample({ enrolledProfile, embedding, threshold = 0.45 } = {}) {
  const templates = Array.isArray(enrolledProfile?.templates)
    ? enrolledProfile.templates
    : (Array.isArray(enrolledProfile?.embedding) ? [enrolledProfile.embedding] : []);
  if (templates.length === 0) {
    return { recognized: false, state: 'unknown', confidence: 0, reason: 'not_enrolled' };
  }
  if (!Array.isArray(embedding) || embedding.length === 0) {
    return { recognized: false, state: 'unknown', confidence: 0, reason: 'poor_sample' };
  }
  let best = -1;
  for (const tpl of templates) {
    const score = cosineSimilarity(embedding, tpl);
    if (score > best) best = score;
  }
  const confidence = Number(Math.max(0, best).toFixed(4));
  const matched = confidence >= threshold;
  return { recognized: matched, state: matched ? 'matched' : 'unknown', confidence };
}

module.exports = {
  SUPPORTED_LANGUAGES,
  readV3128Prefs,
  writeV3128Prefs,
  searchChatHistory,
  searchVisualMemories,
  verifySpeakerSample,
  registerV3128Handlers,
};
