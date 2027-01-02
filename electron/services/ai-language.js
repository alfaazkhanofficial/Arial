'use strict';

// ═══════════════════════════════════════════════════════════════
//  AI Language Service — 79 Stonic-parity languages + BCP-47 STT map
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

const AUTO = 'auto';

const rawLang = (id, name, native, featured = false, sttOverride = null, script = 'native') => ({
  id,
  code: id,
  bcp47: id === 'hi-ur' ? 'ur-PK' : id,
  name,
  native,
  label: name,
  script,
  stt: sttOverride || [id, 'en-US'],
  featured,
});

const LANGUAGES = Object.freeze([
  rawLang('en-US', 'English', 'English', true, ['en-US'], 'latin'),
  rawLang('hi-ur', 'Hindi / Urdu', 'हिन्दी / اردو', true, ['ur-PK', 'en-US'], 'roman'),
  rawLang('bn-BD', 'Bengali', 'বাংলা', true),
  rawLang('af-ZA', 'Afrikaans', 'Afrikaans'),
  rawLang('am-ET', 'Amharic', 'አማርኛ'),
  rawLang('ar-EG', 'Arabic', 'العربية', true),
  rawLang('hy-AM', 'Armenian', 'Հայերեն'),
  rawLang('as-IN', 'Assamese', 'অসমীয়া'),
  rawLang('az-AZ', 'Azerbaijani', 'Azərbaycan'),
  rawLang('be-BY', 'Belarusian', 'Беларуская'),
  rawLang('bs-BA', 'Bosnian', 'Bosanski'),
  rawLang('bg-BG', 'Bulgarian', 'Български'),
  rawLang('my-MM', 'Burmese', 'မြန်မာ'),
  rawLang('yue-Hant-HK', 'Cantonese', '粵語'),
  rawLang('ca-ES', 'Catalan', 'Català'),
  rawLang('ceb', 'Cebuano', 'Cebuano'),
  rawLang('cmn-Hans-CN', 'Chinese (Mandarin)', '中文（普通话）', true),
  rawLang('hr-HR', 'Croatian', 'Hrvatski'),
  rawLang('cs-CZ', 'Czech', 'Čeština'),
  rawLang('da-DK', 'Danish', 'Dansk'),
  rawLang('nl-NL', 'Dutch', 'Nederlands'),
  rawLang('et-EE', 'Estonian', 'Eesti'),
  rawLang('fil-PH', 'Filipino', 'Filipino'),
  rawLang('fi-FI', 'Finnish', 'Suomi'),
  rawLang('fr-FR', 'French', 'Français', true),
  rawLang('fr-CA', 'French (Canada)', 'Français (Canada)'),
  rawLang('gl-ES', 'Galician', 'Galego'),
  rawLang('ka-GE', 'Georgian', 'ქართული'),
  rawLang('de-DE', 'German', 'Deutsch', true),
  rawLang('el-GR', 'Greek', 'Ελληνικά'),
  rawLang('gu-IN', 'Gujarati', 'ગુજરાતી'),
  rawLang('ha-NG', 'Hausa', 'Hausa'),
  rawLang('he-IL', 'Hebrew', 'עברית'),
  rawLang('hu-HU', 'Hungarian', 'Magyar'),
  rawLang('is-IS', 'Icelandic', 'Íslenska'),
  rawLang('id-ID', 'Indonesian', 'Bahasa Indonesia'),
  rawLang('it-IT', 'Italian', 'Italiano', true),
  rawLang('ja-JP', 'Japanese', '日本語', true),
  rawLang('jv-ID', 'Javanese', 'Basa Jawa'),
  rawLang('kn-IN', 'Kannada', 'ಕನ್ನಡ'),
  rawLang('kk-KZ', 'Kazakh', 'Қазақ'),
  rawLang('km-KH', 'Khmer', 'ខ្មែរ'),
  rawLang('ko-KR', 'Korean', '한국어', true),
  rawLang('ky-KG', 'Kyrgyz', 'Кыргызча'),
  rawLang('lv-LV', 'Latvian', 'Latviešu'),
  rawLang('ln-CD', 'Lingala', 'Lingála'),
  rawLang('lt-LT', 'Lithuanian', 'Lietuvių'),
  rawLang('mk-MK', 'Macedonian', 'Македонски'),
  rawLang('ms-MY', 'Malay', 'Bahasa Melayu'),
  rawLang('ml-IN', 'Malayalam', 'മലയാളം'),
  rawLang('mt-MT', 'Maltese', 'Malti'),
  rawLang('mr-IN', 'Marathi', 'मराठी'),
  rawLang('mn-MN', 'Mongolian', 'Монгол'),
  rawLang('ne-NP', 'Nepali', 'नेपाली'),
  rawLang('nb-NO', 'Norwegian', 'Norsk'),
  rawLang('or-IN', 'Odia', 'ଓଡ଼ିଆ'),
  rawLang('fa-IR', 'Persian', 'فارسی'),
  rawLang('pl-PL', 'Polish', 'Polski'),
  rawLang('pt-BR', 'Portuguese (Brazil)', 'Português (Brasil)', true),
  rawLang('pt-PT', 'Portuguese (Portugal)', 'Português (Portugal)'),
  rawLang('pa-IN', 'Punjabi', 'ਪੰਜਾਬੀ'),
  rawLang('ro-RO', 'Romanian', 'Română'),
  rawLang('ru-RU', 'Russian', 'Русский'),
  rawLang('sr-RS', 'Serbian', 'Српски'),
  rawLang('sd-Arab-IN', 'Sindhi', 'سنڌي'),
  rawLang('sk-SK', 'Slovak', 'Slovenčina'),
  rawLang('sl-SI', 'Slovenian', 'Slovenščina'),
  rawLang('es-ES', 'Spanish (Spain)', 'Español (España)', true),
  rawLang('es-419', 'Spanish (Latin America)', 'Español (Latinoamérica)'),
  rawLang('sw-KE', 'Swahili', 'Kiswahili'),
  rawLang('sv-SE', 'Swedish', 'Svenska'),
  rawLang('tg-TJ', 'Tajik', 'Тоҷикӣ'),
  rawLang('te-IN', 'Telugu', 'తెలుగు'),
  rawLang('th-TH', 'Thai', 'ไทย'),
  rawLang('tr-TR', 'Turkish', 'Türkçe'),
  rawLang('uk-UA', 'Ukrainian', 'Українська'),
  rawLang('ur-PK', 'Urdu', 'اردو', false, ['ur-PK', 'en-US'], 'roman'),
  rawLang('uz-UZ', 'Uzbek', 'Oʻzbek'),
  rawLang('vi-VN', 'Vietnamese', 'Tiếng Việt'),
]);

const BY_ID = new Map(LANGUAGES.map((l) => [l.id, l]));

function findLanguage(code) {
  if (typeof code !== 'string' || code === AUTO) return null;
  const direct = BY_ID.get(code);
  if (direct) return direct;
  const lower = code.trim().toLowerCase();
  for (const lang of LANGUAGES) {
    if (lang.id.toLowerCase() === lower) return lang;
  }
  return null;
}

function describe(lang) {
  if (!lang) return null;
  return {
    id: lang.id,
    code: lang.code,
    bcp47: lang.bcp47,
    name: lang.name,
    native: lang.native,
    script: lang.script,
    stt: [...lang.stt],
    featured: Boolean(lang.featured),
  };
}

const LANGUAGE_OPTIONS = Object.freeze([
  { id: AUTO, code: AUTO, bcp47: AUTO, name: 'Auto (Detect language)', native: 'Auto (Detect language)', label: 'Auto (Detect language)', script: 'native', stt: ['en-US'], featured: true },
  ...LANGUAGES,
]);

class AiLanguage {
  constructor({ userDataDir, broadcast = null, logger = console } = {}) {
    this.file = path.join(userDataDir, 'ai-language.json');
    this.broadcast = broadcast;
    this.logger = logger;
    this.choice = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        const raw = typeof parsed?.choice === 'string' ? parsed.choice.trim() : '';
        if (raw === AUTO || findLanguage(raw)) return raw;
      }
    } catch {}
    return AUTO;
  }

  _save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({
      choice: this.choice,
      updatedAt: new Date().toISOString(),
    }, null, 2), 'utf8');
  }

  current() {
    return describe(findLanguage(this.choice));
  }

  getState() {
    const cur = this.current();
    return {
      choice: this.choice,
      language: cur,
      options: LANGUAGE_OPTIONS,
      languages: LANGUAGES,
      featured: LANGUAGES.filter((l) => l.featured),
    };
  }

  setLanguage(nextCode) {
    const raw = typeof nextCode === 'string' ? nextCode.trim() : '';
    const valid = raw === AUTO || Boolean(findLanguage(raw));
    if (!raw || !valid) {
      return { ok: false, error: 'bad_language' };
    }
    this.choice = raw;
    try {
      this._save();
    } catch (err) {
      this.logger.warn?.('[Language] pasand save nahi hui:', err?.message || err);
      return { ok: false, error: 'save_failed', detail: err?.message };
    }
    const state = this.getState();
    this._broadcast(state);
    return { ok: true, state };
  }

  _broadcast(state) {
    if (typeof this.broadcast === 'function') {
      try { this.broadcast('language:state', state); } catch {}
    }
  }
}

function createAiLanguageService(opts = {}) {
  const svc = new AiLanguage(opts);
  return {
    getState: () => svc.getState(),
    setLanguage: (code) => svc.setLanguage(code),
    current: () => svc.current(),
    findLanguage,
    describe,
    AiLanguage,
    LANGUAGE_OPTIONS,
    LANGUAGES,
    AUTO,
  };
}

module.exports = {
  createAiLanguageService,
  AiLanguage,
  LANGUAGE_OPTIONS,
  LANGUAGES,
  AUTO,
  findLanguage,
  describe,
};
