'use strict';

const { createCinemaControl } = require('./cinema-control');

function createOnboardingCinema({ getMainWindow } = {}) {
  const cinema = createCinemaControl({ getMainWindow });
  return {
    ...cinema,
    startOnboardingSequence: (opts = {}) => cinema.start({ ...opts, scene: opts.scene || 'onboarding' }),
  };
}

module.exports = { createOnboardingCinema };
