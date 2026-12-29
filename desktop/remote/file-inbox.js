'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_CHUNK_BYTES = 16 * 1024;
const BLOCKED_EXTENSIONS = new Set(['.exe', '.bat', '.cmd', '.ps1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.msi', '.scr', '.hta', '.com', '.pif', '.reg']);

function sanitizeRemoteFilename(name) {
  const base = path.basename(String(name || 'upload.bin')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return (!base || base === '.' || base === '..') ? 'upload.bin' : base;
}

function isBlockedAttachmentName(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  return BLOCKED_EXTENSIONS.has(ext);
}

function getDefaultInboxDir() {
  const localAppData = process.env.LOCALAPPDATA || path.join(require('os').homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'Arial', 'remote_inbox');
}

class RemoteFileInbox {
  constructor({ inboxDir = getDefaultInboxDir() } = {}) {
    this.inboxDir = path.resolve(inboxDir);
    this.transfers = new Map();
  }

  startOffer({ transferId, name, size, mime, sha256 }) {
    if (!transferId || typeof size !== 'number' || size < 0 || size > MAX_FILE_BYTES) {
      return { ok: false, reason: 'Files can be up to 50 MB' };
    }
    fs.mkdirSync(this.inboxDir, { recursive: true });
    const safeName = sanitizeRemoteFilename(name);
    if (isBlockedAttachmentName(safeName)) {
      return { ok: false, reason: 'Executable attachments are not permitted' };
    }
    const finalPath = path.resolve(this.inboxDir, `${Date.now()}-${safeName}`);
    if (!finalPath.startsWith(this.inboxDir + path.sep)) return { ok: false, reason: 'Invalid target path' };
    const partPath = `${finalPath}.part`;
    const fd = fs.openSync(partPath, 'w');
    this.transfers.set(transferId, {
      transferId, safeName, finalPath, partPath, size,
      expectedSha256: String(sha256 || '').toLowerCase(),
      mime: String(mime || 'application/octet-stream'),
      nextSeq: 0, receivedBytes: 0, fd, hasher: crypto.createHash('sha256'),
    });
    return { ok: true, transferId, offset: 0 };
  }

  writeChunk(transferId, seq, dataBuf) {
    const tx = this.transfers.get(transferId);
    if (!tx) return { ok: false, reason: 'unknown_transfer' };
    if (seq !== tx.nextSeq) return { ok: false, reason: 'seq_mismatch', expectedSeq: tx.nextSeq };
    const buf = Buffer.isBuffer(dataBuf) ? dataBuf : Buffer.from(dataBuf);
    if (buf.length > MAX_CHUNK_BYTES || tx.receivedBytes + buf.length > tx.size || tx.receivedBytes + buf.length > MAX_FILE_BYTES) {
      this.abort(transferId);
      return { ok: false, reason: 'size_exceeded' };
    }
    fs.writeSync(tx.fd, buf);
    tx.hasher.update(buf);
    tx.receivedBytes += buf.length;
    tx.nextSeq += 1;
    return { ok: true, seq };
  }

  complete(transferId, declaredSha256) {
    const tx = this.transfers.get(transferId);
    if (!tx) return { ok: false, reason: 'unknown_transfer' };
    try { fs.closeSync(tx.fd); } catch {}
    this.transfers.delete(transferId);
    const actualSha = tx.hasher.digest('hex').toLowerCase();
    const expected = String(declaredSha256 || tx.expectedSha256).toLowerCase();
    if (tx.receivedBytes !== tx.size || (expected && actualSha !== expected)) {
      try { fs.rmSync(tx.partPath, { force: true }); } catch {}
      return { ok: false, reason: 'hash_or_size_mismatch' };
    }
    fs.renameSync(tx.partPath, tx.finalPath);
    return { ok: true, path: tx.finalPath, name: tx.safeName, size: tx.receivedBytes, sha256: actualSha, mime: tx.mime };
  }

  abort(transferId) {
    const tx = this.transfers.get(transferId);
    if (!tx) return false;
    try { fs.closeSync(tx.fd); } catch {}
    try { fs.rmSync(tx.partPath, { force: true }); } catch {}
    this.transfers.delete(transferId);
    return true;
  }

  cleanupStale(maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
    if (!fs.existsSync(this.inboxDir)) return 0;
    const cutoff = Date.now() - maxAgeMs;
    let removed = 0;
    for (const name of fs.readdirSync(this.inboxDir)) {
      const full = path.join(this.inboxDir, name);
      try {
        const st = fs.statSync(full);
        if (st.isFile() && st.mtimeMs < cutoff) {
          fs.unlinkSync(full);
          removed += 1;
        }
      } catch {}
    }
    return removed;
  }
}

module.exports = { RemoteFileInbox, sanitizeRemoteFilename, isBlockedAttachmentName, getDefaultInboxDir, MAX_FILE_BYTES, MAX_CHUNK_BYTES };
