'use strict';

const fs = require('fs');
const path = require('path');

const LANGUAGE_OPTIONS = Object.freeze([
  { code: 'auto', bcp47: 'auto', name: 'Auto (Detect language)', native: 'Auto (Detect language)', label: 'Auto (Detect language)', featured: true },
  { code: 'en-US', bcp47: 'en-US', name: 'English (US)', native: 'English (US)', label: 'English (US)', featured: true },
  { code: 'ur-PK', bcp47: 'ur-PK', name: 'Urdu', native: 'اردو', label: 'Urdu', featured: true },
  { code: 'hi-IN', bcp47: 'hi-IN', name: 'Hindi', native: 'हिन्दी', label: 'Hindi', featured: true },
  { code: 'ar-EG', bcp47: 'ar-EG', name: 'Arabic', native: 'العربية', label: 'Arabic', featured: true },
  { code: 'es-ES', bcp47: 'es-ES', name: 'Spanish', native: 'Español', label: 'Spanish', featured: true },
  { code: 'fr-FR', bcp47: 'fr-FR', name: 'French', native: 'Français', label: 'French', featured: true },
  { code: 'de-DE', bcp47: 'de-DE', name: 'German', native: 'Deutsch', label: 'German', featured: true },
  { code: 'zh-CN', bcp47: 'zh-CN', name: 'Chinese (Simplified)', native: '简体中文', label: 'Chinese (Simplified)', featured: true },
  { code: 'ja-JP', bcp47: 'ja-JP', name: 'Japanese', native: '日本語', label: 'Japanese', featured: true },
  { code: 'ko-KR', bcp47: 'ko-KR', name: 'Korean', native: '한국어', label: 'Korean', featured: false },
  { code: 'pt-BR', bcp47: 'pt-BR', name: 'Portuguese', native: 'Português', label: 'Portuguese', featured: false },
  { code: 'ru-RU', bcp47: 'ru-RU', name: 'Russian', native: 'Русский', label: 'Russian', featured: false },
  { code: 'tr-TR', bcp47: 'tr-TR', name: 'Turkish', native: 'Türkçe', label: 'Turkish', featured: false },
  { code: 'it-IT', bcp47: 'it-IT', name: 'Italian', native: 'Italiano', label: 'Italian', featured: false },
  { code: 'nl-NL', bcp47: 'nl-NL', name: 'Dutch', native: 'Nederlands', label: 'Dutch', featured: false },
  { code: 'pl-PL', bcp47: 'pl-PL', name: 'Polish', native: 'Polski', label: 'Polish', featured: false },
  { code: 'id-ID', bcp47: 'id-ID', name: 'Indonesian', native: 'Bahasa Indonesia', label: 'Indonesian', featured: false },
  { code: 'vi-VN', bcp47: 'vi-VN', name: 'Vietnamese', native: 'Tiếng Việt', label: 'Vietnamese', featured: false },
  { code: 'th-TH', bcp47: 'th-TH', name: 'Thai', native: 'ไทย', label: 'Thai', featured: false },
  { code: 'bn-BD', bcp47: 'bn-BD', name: 'Bengali', native: 'বাংলা', label: 'Bengali', featured: false },
  { code: 'pa-IN', bcp47: 'pa-IN', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', label: 'Punjabi', featured: false },
  { code: 'fa-IR', bcp47: 'fa-IR', name: 'Persian', native: 'فارسی', label: 'Persian', featured: false },
  { code: 'uk-UA', bcp47: 'uk-UA', name: 'Ukrainian', native: 'Українська', label: 'Ukrainian', featured: false },
]);

function createAiLanguageService({ userDataDir, broadcast } = {}) {
  const filePath = path.join(userDataDir, 'ai-language.json');
  let choice = 'auto';

  function load() {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (parsed && typeof parsed.choice === 'string' && parsed.choice.trim()) {
          choice = parsed.choice.trim();
        }
      }
    } catch {}
    return getState();
  }

  function save() {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({ choice, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
  }

  function getState() {
    const mapped = LANGUAGE_OPTIONS.map((o) => ({
      ...o,
      id: o.code,
      script: /^(ur|hi|ar|fa|bn|pa)/i.test(o.code) ? 'roman' : 'native',
    }));
    const current = mapped.find((o) => o.id === choice) || mapped[0];
    return {
      choice,
      language: current && current.id !== 'auto' ? current : null,
      options: mapped,
      languages: mapped,
      featured: mapped.filter((o) => o.featured),
    };
  }

  function setLanguage(nextCode) {
    const clean = String(nextCode || '').trim();
    if (!clean) return { ok: false, error: 'bad_language' };
    choice = clean;
    try {
      save();
    } catch (err) {
      return { ok: false, error: 'save_failed', detail: err?.message };
    }
    const state = getState();
    if (typeof broadcast === 'function') {
      try { broadcast('language:state', state); } catch {}
    }
    return { ok: true, state };
  }

  load();
  return { getState, setLanguage, LANGUAGE_OPTIONS };
}

module.exports = { createAiLanguageService, LANGUAGE_OPTIONS };
