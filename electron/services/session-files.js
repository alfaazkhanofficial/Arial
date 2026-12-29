'use strict';

const fs = require('fs');
const path = require('path');

function createSessionFiles({ userDataDir } = {}) {
  const stageDir = path.join(userDataDir, 'staged_session_files');

  function stage(files = []) {
    fs.mkdirSync(stageDir, { recursive: true });
    const staged = [];
    for (const f of Array.isArray(files) ? files : []) {
      const src = typeof f === 'string' ? f : f?.path;
      if (!src || !fs.existsSync(src)) continue;
      const dest = path.join(stageDir, `${Date.now()}_${path.basename(src)}`);
      fs.copyFileSync(src, dest);
      staged.push({ originalPath: src, stagedPath: dest, name: path.basename(src) });
    }
    return { ok: true, staged };
  }

  function clear() {
    if (fs.existsSync(stageDir)) {
      for (const f of fs.readdirSync(stageDir)) {
        try { fs.unlinkSync(path.join(stageDir, f)); } catch {}
      }
    }
    return { ok: true };
  }

  return { stage, clear, stageDir };
}

module.exports = { createSessionFiles };
