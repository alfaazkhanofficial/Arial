'use strict';

const { app, ipcMain } = require('electron');
const { createCinemaControl } = require('../../services/cinema-control');
const { createOnboardingFilm } = require('../../services/onboarding-film');

let _cinema = null;
let _film = null;

function registerCinemaAndFilmHandlers({ getMainWindow } = {}) {
  if (!_cinema) _cinema = createCinemaControl({ getMainWindow });
  if (!_film) _film = createOnboardingFilm({ userDataDir: app.getPath('userData') });

  const handle = (channel, fn) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, fn);
  };

  handle('cinema:prepare', async (_ev, opts = {}) => _cinema.prepare(opts));
  handle('cinema:start', async (_ev, opts = {}) => _cinema.start(opts));
  handle('cinema:ready', async () => _cinema.ready());
  handle('cinema:act', async (_ev, action = {}) => _cinema.act(action));
  handle('cinema:music', async (_ev, opts = {}) => _cinema.music(opts));

  handle('film:brief', async (_ev, opts = {}) => _film.brief(opts));
  handle('film:make', async (_ev, opts = {}) => _film.make(opts));
  handle('film:forget', async () => _film.forget());
}

module.exports = { registerCinemaAndFilmHandlers };
