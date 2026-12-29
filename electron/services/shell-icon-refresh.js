'use strict';

const { execFile } = require('child_process');

function refreshShellIcons() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve({ ok: true, skipped: true });
    }
    execFile('ie4uinit.exe', ['-show'], { windowsHide: true, timeout: 5000 }, (err) => {
      resolve({ ok: !err, error: err ? err.message : null });
    });
  });
}

module.exports = { refreshShellIcons };
