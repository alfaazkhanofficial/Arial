'use strict';

function createCinemaControl({ getMainWindow } = {}) {
  let state = {
    prepared: false,
    started: false,
    ready: false,
    musicPlaying: false,
    scene: null,
    updatedAt: null,
  };

  function emit(channel, payload) {
    try {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    } catch {}
  }

  function prepare(opts = {}) {
    state = { ...state, prepared: true, scene: opts.scene || 'intro', updatedAt: Date.now() };
    emit('cinema:state', state);
    return { ok: true, state };
  }

  function start(opts = {}) {
    state = { ...state, prepared: true, started: true, scene: opts.scene || state.scene || 'intro', updatedAt: Date.now() };
    emit('cinema:state', state);
    return { ok: true, state };
  }

  function ready() {
    state = { ...state, ready: true, updatedAt: Date.now() };
    emit('cinema:state', state);
    return { ok: true, state };
  }

  function act(action = {}) {
    state = { ...state, lastAction: action, updatedAt: Date.now() };
    emit('cinema:action', action);
    return { ok: true, action, state };
  }

  function music({ playing = true, track = '' } = {}) {
    state = { ...state, musicPlaying: Boolean(playing), track: String(track || ''), updatedAt: Date.now() };
    emit('cinema:music', { playing: state.musicPlaying, track: state.track });
    return { ok: true, state };
  }

  return { prepare, start, ready, act, music, getState: () => ({ ...state }) };
}

module.exports = { createCinemaControl };
