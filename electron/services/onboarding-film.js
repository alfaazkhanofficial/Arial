'use strict';

const fs = require('fs');
const path = require('path');

function createOnboardingFilm({ userDataDir } = {}) {
  const filmFile = path.join(userDataDir, 'onboarding_film.json');

  function read() {
    try {
      if (!fs.existsSync(filmFile)) return null;
      return JSON.parse(fs.readFileSync(filmFile, 'utf8'));
    } catch {
      return null;
    }
  }

  function brief({ answers = {}, characterId = 'female_assistant', name = 'User' } = {}) {
    return {
      ok: true,
      brief: {
        name: String(name || 'User'),
        characterId: String(characterId || 'female_assistant'),
        answers: answers && typeof answers === 'object' ? answers : {},
        beats: ['awakening', 'first_contact', 'memory_seed'],
      },
    };
  }

  function make(payload = {}) {
    const film = {
      id: `film_${Date.now()}`,
      ...brief(payload).brief,
      createdAt: new Date().toISOString(),
      status: 'ready',
    };
    fs.mkdirSync(path.dirname(filmFile), { recursive: true });
    fs.writeFileSync(filmFile, JSON.stringify(film, null, 2), 'utf8');
    return { ok: true, film };
  }

  function forget() {
    if (fs.existsSync(filmFile)) fs.unlinkSync(filmFile);
    return { ok: true };
  }

  return { brief, make, forget, read };
}

module.exports = { createOnboardingFilm };
