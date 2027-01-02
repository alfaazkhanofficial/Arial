'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const facelockCore = require('../electron/services/facelock-core');

describe('Phase 1 Fixes Verification', () => {
  it('facelock-core rejects weak and repeated PINs and requires exact 6 digits', () => {
    for (const bad of ['123456', '654321', '123123', '112233', '121212', '000000', '999999', '1234', '12345678', 'abcdef']) {
      assert.equal(facelockCore.isValidPin(bad), false, `expected invalid PIN for ${bad}`);
    }
    assert.equal(facelockCore.isValidPin('482915'), true);
    assert.equal(facelockCore.isValidPin('904182'), true);
  });

  it('swap-helper.exe is built in swap-helper-dist and resources with valid PE header', () => {
    const paths = [
      path.join(rootDir, 'swap-helper-dist', 'swap-helper.exe'),
      path.join(rootDir, 'resources', 'swap-helper.exe'),
    ];
    for (const exe of paths) {
      assert.equal(fs.existsSync(exe), true, `missing ${exe}`);
      const buf = fs.readFileSync(exe);
      assert.ok(buf.length > 8192, `swap-helper.exe unexpectedly small: ${buf.length}`);
      assert.equal(buf.subarray(0, 2).toString('latin1'), 'MZ');
    }
    if (process.platform === 'win32') {
      const res = spawnSync(paths[0], [], { windowsHide: true });
      assert.equal(res.status, 2);
    }
  });

  it('renderer fixes QI0=760 breakpoint and wires submit-feedback to Electron IPC', () => {
    const bundle = fs.readFileSync(path.join(rootDir, 'dist', 'assets', 'index-arial.js'), 'utf8');
    assert.equal(bundle.includes('const QI0=99999,'), false);
    assert.equal(bundle.includes('const QI0=760,'), true);
    assert.equal(bundle.includes('window.electronAPI?.invoke){const r=await window.electronAPI.invoke("submit-feedback"'), true);

    const preload = fs.readFileSync(path.join(rootDir, 'electron', 'preload.js'), 'utf8');
    assert.equal(preload.includes("'submit-feedback'"), true);
  });
});
