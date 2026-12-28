'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ArialAutoUpdater, compareSemver, isHttpsFeedUrl } = require('../electron/services/arial-updater');

describe('ARIAL PC Auto-Updater', () => {
  it('compares semantic versions accurately and rejects downgrades', () => {
    assert.equal(compareSemver('3.2.0', '3.1.24'), 1);
    assert.equal(compareSemver('3.1.24', '3.1.24'), 0);
    assert.equal(compareSemver('3.1.20', '3.1.24'), -1);
  });

  it('enforces HTTPS-only update feed URLs', () => {
    assert.equal(isHttpsFeedUrl('https://github.com/arial/releases/latest/download'), true);
    assert.equal(isHttpsFeedUrl('http://insecure.example.com/feed'), false);
    assert.equal(isHttpsFeedUrl(''), false);
  });

  it('reports unconfigured honestly when no feed URL or app-update.yml exists', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-upd-'));
    const updater = new ArialAutoUpdater({ userDataDir: tmpDir, currentVersion: '3.1.24', feedUrl: '' });
    const res = await updater.checkForUpdates({ manual: true });
    assert.equal(res.state, 'unconfigured');
    assert.equal(updater.getCompatibilityInfo().remoteProtocolVersion, 1);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('respects auto_update.json disabled preference for background checks', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-upd-'));
    fs.writeFileSync(path.join(tmpDir, 'auto_update.json'), JSON.stringify({ enabled: false }));
    const updater = new ArialAutoUpdater({ userDataDir: tmpDir, currentVersion: '3.1.24', feedUrl: 'https://example.com' });
    const res = await updater.checkForUpdates({ manual: false });
    assert.equal(res.state, 'disabled');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('does not hardcode updates.stonicai.com in staged-updater.js', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'electron', 'services', 'staged-updater.js'), 'utf8');
    assert.equal(src.includes('https://updates.stonicai.com'), false);
  });
});
