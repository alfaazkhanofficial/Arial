'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function canonicalManifestBytes(manifest = {}) {
  const ordered = {
    version: String(manifest.version || ''),
    platform: String(manifest.platform || ''),
    sha256: String(manifest.sha256 || '').toLowerCase(),
    size: Number(manifest.size || 0),
    keyId: String(manifest.keyId || ''),
  };
  return Buffer.from(JSON.stringify(ordered), 'utf8');
}

function verifySignedManifest({ manifest, signatureBase64, publicKeyPem, artifactPath, currentVersion = '0.0.0', expectedPlatform = 'win32' } = {}) {
  if (!manifest || !signatureBase64 || !publicKeyPem) {
    return { ok: false, reason: 'missing_signature_or_key' };
  }
  if (String(manifest.platform || '') !== expectedPlatform) {
    return { ok: false, reason: 'platform_mismatch' };
  }
  if (compareSemver(manifest.version, currentVersion) <= 0) {
    return { ok: false, reason: 'downgrade_rejected' };
  }
  let sigOk = false;
  try {
    const data = canonicalManifestBytes(manifest);
    const sigBuf = Buffer.from(String(signatureBase64), 'base64');
    sigOk = crypto.verify(null, data, publicKeyPem, sigBuf) || crypto.verify('sha256', data, publicKeyPem, sigBuf);
  } catch {
    sigOk = false;
  }
  if (!sigOk) return { ok: false, reason: 'invalid_signature' };

  if (artifactPath) {
    try {
      const buf = fs.readFileSync(artifactPath);
      if (Number(manifest.size) && buf.length !== Number(manifest.size)) {
        return { ok: false, reason: 'size_mismatch' };
      }
      const actualSha = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
      if (String(manifest.sha256 || '').toLowerCase() !== actualSha) {
        return { ok: false, reason: 'hash_mismatch' };
      }
    } catch {
      return { ok: false, reason: 'artifact_unreadable' };
    }
  }
  return { ok: true, version: manifest.version, keyId: manifest.keyId || '' };
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function isHttpsFeedUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

class ArialAutoUpdater {
  constructor(opts = {}) {
    this.app = opts.app;
    this.ipcMain = opts.ipcMain;
    this.getMainWindow = opts.getMainWindow || (() => null);
    this.teardownBeforeInstall = opts.teardownBeforeInstall || (() => {});
    this.userDataDir = opts.userDataDir || '';
    this.currentVersion = opts.currentVersion || (this.app?.getVersion?.() || '3.1.25');
    this.feedUrl = opts.feedUrl ?? (process.env.ARIAL_UPDATE_FEED_URL || '');
    this.autoUpdater = opts.autoUpdater || null;
    this.status = {
      state: 'idle',
      currentVersion: this.currentVersion,
      availableVersion: null,
      releaseNotes: null,
      progress: 0,
      error: null,
      checkedAt: null,
    };
    this._timer = null;
  }

  isAutoUpdateEnabled() {
    try {
      if (!this.userDataDir) return true;
      const p = path.join(this.userDataDir, 'auto_update.json');
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (parsed && typeof parsed.enabled === 'boolean') return parsed.enabled;
      }
    } catch { /* default enabled */ }
    return true;
  }

  _emit(patch) {
    this.status = { ...this.status, ...patch };
    try {
      const win = this.getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('update-status', this.status);
      }
    } catch { /* */ }
    return this.status;
  }

  getCompatibilityInfo() {
    return {
      desktopVersion: this.currentVersion,
      remoteProtocolVersion: 1,
      minAndroidVersion: '3.1.29',
      updateFeedConfigured: isHttpsFeedUrl(this.feedUrl) || Boolean(this._hasAppUpdateYml()),
      autoUpdateEnabled: this.isAutoUpdateEnabled(),
    };
  }

  _hasAppUpdateYml() {
    try {
      if (!this.app?.isPackaged) return false;
      return fs.existsSync(path.join(process.resourcesPath || '', 'app-update.yml'));
    } catch {
      return false;
    }
  }

  _ensureElectronUpdater() {
    if (this.autoUpdater) return this.autoUpdater;
    try {
      const { autoUpdater } = require('electron-updater');
      this.autoUpdater = autoUpdater;
      return autoUpdater;
    } catch {
      return null;
    }
  }

  init() {
    if (this.ipcMain) {
      const replace = (ch, fn) => {
        try { this.ipcMain.removeHandler(ch); } catch { /* */ }
        this.ipcMain.handle(ch, fn);
      };
      replace('check-for-updates', async () => this.checkForUpdates({ manual: true }));
      replace('download-update', async () => this.downloadUpdate());
      replace('install-update', async () => this.installUpdate());
      replace('get-update-status', async () => this.status);
      replace('get-update-compatibility', async () => this.getCompatibilityInfo());
    }

    const updater = this._ensureElectronUpdater();
    if (updater && typeof updater.on === 'function') {
      updater.autoDownload = true;
      updater.autoInstallOnAppQuit = true;
      updater.on('checking-for-update', () => this._emit({ state: 'checking', error: null }));
      updater.on('update-available', (info) => this._emit({
        state: 'available',
        availableVersion: info?.version || null,
        releaseNotes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : null,
      }));
      updater.on('update-not-available', () => this._emit({
        state: 'not-available',
        availableVersion: null,
        checkedAt: Date.now(),
      }));
      updater.on('download-progress', (p) => this._emit({
        state: 'downloading',
        progress: Math.round(Number(p?.percent || 0)),
      }));
      updater.on('update-downloaded', (info) => this._emit({
        state: 'downloaded',
        availableVersion: info?.version || this.status.availableVersion,
        progress: 100,
      }));
      updater.on('error', (err) => this._emit({
        state: 'error',
        error: err?.message || 'Update check failed.',
      }));
    }

    if (this.isAutoUpdateEnabled()) {
      this._timer = setInterval(() => {
        if (this.isAutoUpdateEnabled()) this.checkForUpdates({ manual: false });
      }, 6 * 60 * 60 * 1000);
      if (this._timer.unref) this._timer.unref();
    }
  }

  async checkForUpdates({ manual = false } = {}) {
    if (!manual && !this.isAutoUpdateEnabled()) {
      return this._emit({ state: 'disabled', checkedAt: Date.now() });
    }

    if (this.feedUrl && !isHttpsFeedUrl(this.feedUrl)) {
      return this._emit({
        state: 'error',
        error: 'Update feed URL must use HTTPS.',
        checkedAt: Date.now(),
      });
    }

    if (isHttpsFeedUrl(this.feedUrl)) {
      this._emit({ state: 'checking', error: null });
      try {
        const res = await fetch(`${this.feedUrl.replace(/\/$/, '')}/latest-pc.json`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const manifest = await res.json();
        const remoteVer = String(manifest?.version || '').trim();
        if (!remoteVer || compareSemver(remoteVer, this.currentVersion) <= 0) {
          return this._emit({ state: 'not-available', availableVersion: null, checkedAt: Date.now() });
        }
        return this._emit({
          state: 'available',
          availableVersion: remoteVer,
          releaseNotes: manifest?.releaseNotes || null,
          checkedAt: Date.now(),
        });
      } catch (err) {
        return this._emit({ state: 'error', error: err.message, checkedAt: Date.now() });
      }
    }

    const updater = this._ensureElectronUpdater();
    if (updater && this._hasAppUpdateYml()) {
      try {
        await updater.checkForUpdates();
        return this.status;
      } catch (err) {
        return this._emit({ state: 'error', error: err.message, checkedAt: Date.now() });
      }
    }

    return this._emit({
      state: 'unconfigured',
      error: null,
      checkedAt: Date.now(),
    });
  }

  async downloadUpdate() {
    const updater = this._ensureElectronUpdater();
    if (updater && typeof updater.downloadUpdate === 'function' && this._hasAppUpdateYml()) {
      try {
        this._emit({ state: 'downloading', progress: this.status.progress || 0, error: null });
        await updater.downloadUpdate();
        return this.status;
      } catch (err) {
        return this._emit({ state: 'error', error: err.message, checkedAt: Date.now() });
      }
    }
    return this.checkForUpdates({ manual: true });
  }

  async installUpdate() {
    if (this.status.state !== 'downloaded') {
      return { ok: false, error: 'No downloaded update is ready to install.' };
    }
    const updater = this._ensureElectronUpdater();
    if (!updater) return { ok: false, error: 'Updater module unavailable.' };
    try {
      await Promise.resolve(this.teardownBeforeInstall());
      updater.quitAndInstall(false, true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}

module.exports = {
  ArialAutoUpdater,
  compareSemver,
  isHttpsFeedUrl,
  canonicalManifestBytes,
  verifySignedManifest,
};
