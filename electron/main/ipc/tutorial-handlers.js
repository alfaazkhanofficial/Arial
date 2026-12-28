const { ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const TUTORIAL_VIDEOS = Object.freeze({
  'ai-engine-guide': 'arial-ai-engine-guide.mp4',
});

const CLOUD_TUTORIAL_URLS = Object.freeze({
  'ai-engine-guide': 'https://arial-remote.alfaazkhan3617.workers.dev/arial-ai-engine-guide.mp4',
});

function tutorialVideoPath(id, mediaDir) {
  const name = Object.prototype.hasOwnProperty.call(TUTORIAL_VIDEOS, id) ? TUTORIAL_VIDEOS[id] : null;
  if (!name || !mediaDir) return null;
  return path.join(mediaDir, name);
}

function registerTutorialHandlers({ getMediaDir } = {}) {
  const resolve = (id) => {
    try {
      return tutorialVideoPath(String(id || ''), typeof getMediaDir === 'function' ? getMediaDir() : null);
    } catch {
      return null;
    }
  };

  ipcMain.handle('tutorial-video:info', async (event, id) => {
    const key = String(id || '');
    const cloudUrl = Object.prototype.hasOwnProperty.call(CLOUD_TUTORIAL_URLS, key) ? CLOUD_TUTORIAL_URLS[key] : null;
    if (cloudUrl) return { ok: true, available: true, url: cloudUrl };
    const file = resolve(key);
    if (!file) return { ok: false, available: false };
    try {
      const { size } = await fs.promises.stat(file);
      return { ok: true, available: size > 0 };
    } catch {
      return { ok: true, available: false };
    }
  });

  ipcMain.handle('tutorial-video:open-external', async (event, id) => {
    const key = String(id || '');
    const cloudUrl = Object.prototype.hasOwnProperty.call(CLOUD_TUTORIAL_URLS, key) ? CLOUD_TUTORIAL_URLS[key] : null;
    if (cloudUrl) {
      try {
        await shell.openExternal(cloudUrl);
        return { ok: true, url: cloudUrl };
      } catch {}
    }
    const file = resolve(key);
    if (!file) return { ok: false, error: 'unknown_video' };
    try {
      await fs.promises.access(file, fs.constants.R_OK);
    } catch {
      return { ok: false, error: 'missing' };
    }
    const failure = await shell.openPath(file);
    return failure ? { ok: false, error: failure } : { ok: true };
  });
}

module.exports = { registerTutorialHandlers, tutorialVideoPath, TUTORIAL_VIDEOS, CLOUD_TUTORIAL_URLS };
