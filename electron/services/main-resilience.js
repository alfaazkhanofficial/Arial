'use strict';

// ═══════════════════════════════════════════════════════════════
//  Main Resilience — Rotating file logger, EPIPE guard & renderer recovery
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_LOG_BYTES = 2 * 1024 * 1024; // 2 MiB rotating threshold

function createBootLogger({
  logPath,
  maxBytes = DEFAULT_MAX_LOG_BYTES,
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  let bytesWritten = 0;
  let consoleBroken = false;
  let didWarnBroken = false;

  try {
    if (logPath) {
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      if (fs.existsSync(logPath)) {
        bytesWritten = fs.statSync(logPath).size || 0;
      }
    }
  } catch {}

  function rotateIfNeeded(nextLen) {
    if (!logPath || bytesWritten + nextLen < maxBytes) return;
    try {
      const backup = `${logPath}.1`;
      try { fs.rmSync(backup, { force: true }); } catch {}
      if (fs.existsSync(logPath)) {
        fs.renameSync(logPath, backup);
      }
      bytesWritten = 0;
    } catch {}
  }

  function appendLine(line) {
    if (!logPath) return;
    const text = String(line || '');
    const normalized = text.endsWith('\n') ? text : `${text}\n`;
    const byteLen = Buffer.byteLength(normalized, 'utf8');
    rotateIfNeeded(byteLen);
    try {
      fs.appendFileSync(logPath, normalized, 'utf8');
      bytesWritten += byteLen;
    } catch {}
  }

  function onStreamError(err) {
    if (err && err.code === 'EPIPE') {
      consoleBroken = true;
      if (!didWarnBroken) {
        didWarnBroken = true;
        appendLine(`[${new Date().toISOString()}] [WARN] [ARIAL Logger] Console stream closed (EPIPE); logging to file only.`);
      }
    }
  }

  function attachStreamGuards() {
    if (stdout && typeof stdout.on === 'function') {
      stdout.on('error', onStreamError);
    }
    if (stderr && typeof stderr.on === 'function') {
      stderr.on('error', onStreamError);
    }
  }

  return {
    appendLine,
    attachStreamGuards,
    onStreamError,
    isConsoleBroken: () => consoleBroken,
    getBytesWritten: () => bytesWritten,
  };
}

function attachWindowRecovery(win, {
  dialog = null,
  onQuit = null,
  isQuitting = () => false,
  hangTimeoutMs = 12000,
  logger = console,
} = {}) {
  if (!win || win.isDestroyed?.()) return () => {};
  let hangTimer = null;
  let dialogOpen = false;

  const clearHangTimer = () => {
    if (hangTimer) {
      clearTimeout(hangTimer);
      hangTimer = null;
    }
  };

  win.on('closed', clearHangTimer);

  win.on('responsive', () => {
    clearHangTimer();
    logger.log?.('[Main] Renderer responsive again.');
  });

  win.on('unresponsive', () => {
    logger.warn?.('[Main] Renderer is unresponsive.');
    if (hangTimer || dialogOpen) return;
    hangTimer = setTimeout(async () => {
      hangTimer = null;
      if (win.isDestroyed?.() || isQuitting() || dialogOpen) return;
      if (!dialog || typeof dialog.showMessageBox !== 'function') return;
      dialogOpen = true;
      try {
        const res = await dialog.showMessageBox(win, {
          type: 'warning',
          buttons: ['Keep waiting', 'Reload ARIAL', 'Quit ARIAL'],
          defaultId: 0,
          cancelId: 0,
          title: 'ARIAL is not responding',
          message: 'ARIAL has stopped responding.',
          detail: 'You can keep waiting, reload the interface (background agents keep running), or quit ARIAL completely.',
        });
        if (win.isDestroyed?.()) return;
        if (res.response === 1) win.reload();
        else if (res.response === 2 && typeof onQuit === 'function') onQuit('unresponsive-quit');
      } catch (err) {
        logger.warn?.('[Main] Unresponsive dialog failed:', err?.message || err);
      } finally {
        dialogOpen = false;
      }
    }, Math.max(500, hangTimeoutMs));
    hangTimer.unref?.();
  });

  win.webContents?.on('render-process-gone', async (_event, details = {}) => {
    clearHangTimer();
    const reason = details.reason || 'unknown';
    logger.error?.(`[Main] Renderer process gone: reason=${reason}, exitCode=${details.exitCode ?? 'unknown'}`);
    if (isQuitting() || win.isDestroyed?.() || reason === 'clean-exit') return;
    if (!dialog || typeof dialog.showMessageBox !== 'function') {
      try { win.reload(); } catch {}
      return;
    }
    if (dialogOpen) return;
    dialogOpen = true;
    try {
      const res = await dialog.showMessageBox(win, {
        type: 'error',
        buttons: ['Reload ARIAL', 'Quit ARIAL'],
        defaultId: 0,
        cancelId: 1,
        title: 'ARIAL stopped unexpectedly',
        message: 'The ARIAL interface crashed.',
        detail: `Reason: ${reason}. Reloading keeps your background agents running.`,
      });
      if (win.isDestroyed?.()) return;
      if (res.response === 0) win.reload();
      else if (res.response === 1 && typeof onQuit === 'function') onQuit('renderer-crash-quit');
    } catch (err) {
      logger.warn?.('[Main] Crash dialog failed:', err?.message || err);
    } finally {
      dialogOpen = false;
    }
  });

  return clearHangTimer;
}

module.exports = {
  createBootLogger,
  attachWindowRecovery,
  DEFAULT_MAX_LOG_BYTES,
};
