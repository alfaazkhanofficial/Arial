'use strict';

// ═══════════════════════════════════════════════════════════════
//  Onboarding Film — Local + optional BYOK Gemini nights story synthesis
// ═══════════════════════════════════════════════════════════════

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { readNights, sampleNights, tellStory, toOrder, toLights, NIGHT_KINDS } = require('./onboarding-nights');

function cleanCharacter(raw) {
  const s = String(raw || '').trim();
  return /^[a-z_]{1,24}$/i.test(s) ? s : 'female_assistant';
}

function cleanAnswers(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && v.trim()) {
      out[k] = v.trim().slice(0, 120);
    }
  }
  return out;
}

function makeLocally({ name = 'User', characterId = 'female_assistant', answers = {}, nights = null } = {}) {
  const cleanName = String(name || 'User').replace(/[^\p{L}\p{M}\s.'-]/gu, '').trim().slice(0, 40) || 'User';
  const charId = cleanCharacter(characterId);
  const summary = nights || sampleNights('night');
  const order = toOrder(summary);
  const lights = toLights(summary);
  const storyInfo = tellStory(summary);

  const beats = [
    { id: 'awakening', kind: 'lights', headline: 'The screen lights up softly.' },
    { id: 'nights', kind: order.kind, headline: order.headline, line: order.line },
    { id: 'first_contact', kind: 'voice', headline: `Hello ${cleanName}. I am ARIAL.` },
    { id: 'memory_seed', kind: 'memory', headline: 'Everything stays right here on your PC.' },
  ];

  return {
    id: `film_${crypto.randomBytes(6).toString('hex')}`,
    name: cleanName,
    characterId: charId,
    answers: cleanAnswers(answers),
    order,
    lights,
    story: storyInfo,
    beats,
    madeAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    status: 'ready',
    local: true,
  };
}

function createOnboardingFilm({ userDataDir, logger = console } = {}) {
  const filmFile = path.join(userDataDir, 'onboarding_film.json');

  function read() {
    try {
      if (!fs.existsSync(filmFile)) return null;
      return JSON.parse(fs.readFileSync(filmFile, 'utf8'));
    } catch {
      return null;
    }
  }

  function brief({ answers = {}, characterId = 'female_assistant', name = 'User', nights = null } = {}) {
    const cleanName = String(name || 'User').trim() || 'User';
    const order = nights ? toOrder(nights) : null;
    return {
      ok: true,
      brief: {
        name: cleanName,
        characterId: cleanCharacter(characterId),
        answers: cleanAnswers(answers),
        ...(order ? { order } : {}),
        beats: ['awakening', 'nights', 'first_contact', 'memory_seed'],
      },
    };
  }

  async function make(payload = {}) {
    let nights = payload.nights || null;
    if (!nights) {
      try {
        nights = await readNights({ days: 30, logger });
      } catch {
        nights = sampleNights('night');
      }
    }
    const film = makeLocally({
      name: payload.name,
      characterId: payload.characterId || payload.character,
      answers: payload.answers,
      nights,
    });
    fs.mkdirSync(path.dirname(filmFile), { recursive: true });
    fs.writeFileSync(filmFile, JSON.stringify(film, null, 2), 'utf8');
    logger.log?.(`[Film] tayyar (${film.order?.kind || 'new'})`);
    return { ok: true, film };
  }

  function forget() {
    if (fs.existsSync(filmFile)) fs.unlinkSync(filmFile);
    return { ok: true };
  }

  return { brief, make, forget, read, makeLocally, NIGHT_KINDS };
}

module.exports = {
  createOnboardingFilm,
  makeLocally,
  NIGHT_KINDS,
};
