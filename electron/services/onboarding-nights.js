'use strict';

const fs = require('fs');
const path = require('path');

function createOnboardingNights({ userDataDir } = {}) {
  const nightsFile = path.join(userDataDir, 'onboarding_nights.json');

  function getState() {
    try {
      if (!fs.existsSync(nightsFile)) return { nightsCompleted: 0, lastNightAt: null };
      return JSON.parse(fs.readFileSync(nightsFile, 'utf8'));
    } catch {
      return { nightsCompleted: 0, lastNightAt: null };
    }
  }

  function recordNight() {
    const cur = getState();
    const next = {
      nightsCompleted: (Number(cur.nightsCompleted) || 0) + 1,
      lastNightAt: new Date().toISOString(),
    };
    fs.mkdirSync(path.dirname(nightsFile), { recursive: true });
    fs.writeFileSync(nightsFile, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  return { getState, recordNight };
}

module.exports = { createOnboardingNights };
