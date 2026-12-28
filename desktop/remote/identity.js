'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return Buffer.from(pad, 'base64');
}

function sha256Base64Url(input) {
  return toBase64Url(crypto.createHash('sha256').update(input).digest());
}

function computeSixDigitSas(pubKeyHashA, pubKeyHashB) {
  const pair = [String(pubKeyHashA || ''), String(pubKeyHashB || '')].sort().join('|');
  const digest = crypto.createHash('sha256').update(`arial-sas-v1:${pair}`).digest();
  return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

class PcIdentityStore {
  constructor({ userDataDir, safeStorage = null } = {}) {
    this.filePath = path.join(userDataDir, 'remote_pc_identity.json');
    this.safeStorage = safeStorage;
    this._identity = null;
  }

  _canEncrypt() {
    try {
      return Boolean(this.safeStorage && typeof this.safeStorage.isEncryptionAvailable === 'function' && this.safeStorage.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  _protect(text) {
    if (this._canEncrypt()) {
      return { enc: 'safeStorage', data: this.safeStorage.encryptString(text).toString('base64') };
    }
    return { enc: 'plain', data: text };
  }

  _unprotect(record) {
    if (!record || !record.data) return null;
    if (record.enc === 'safeStorage') {
      if (!this._canEncrypt()) return null;
      return this.safeStorage.decryptString(Buffer.from(record.data, 'base64'));
    }
    return record.data;
  }

  getOrCreate() {
    if (this._identity) return this._identity;
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        const privPem = this._unprotect(raw.privateKey);
        if (privPem && raw.publicKeySpki && raw.pcId) {
          this._identity = {
            pcId: raw.pcId,
            pcKeyHash: raw.pcKeyHash || sha256Base64Url(raw.publicKeySpki),
            publicKeySpki: raw.publicKeySpki,
            privateKeyPem: privPem,
          };
          return this._identity;
        }
      }
    } catch {}

    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const publicKeySpki = toBase64Url(publicKey);
    const pcKeyHash = sha256Base64Url(publicKeySpki);
    const pcId = pcKeyHash.slice(0, 22);

    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(
      this.filePath,
      JSON.stringify({ version: 1, pcId, pcKeyHash, publicKeySpki, privateKey: this._protect(privateKey) }, null, 2),
      'utf8'
    );

    this._identity = { pcId, pcKeyHash, publicKeySpki, privateKeyPem: privateKey };
    return this._identity;
  }

  sign(payloadStr) {
    const id = this.getOrCreate();
    const signer = crypto.createSign('SHA256');
    signer.update(String(payloadStr));
    signer.end();
    return toBase64Url(signer.sign({ key: id.privateKeyPem, dsaEncoding: 'ieee-p1363' }));
  }

  verifyWithPublicKey(spkiB64Url, payloadStr, sigB64Url) {
    try {
      const keyObj = crypto.createPublicKey({ key: fromBase64Url(spkiB64Url), format: 'der', type: 'spki' });
      const verifier = crypto.createVerify('SHA256');
      verifier.update(String(payloadStr));
      verifier.end();
      return verifier.verify({ key: keyObj, dsaEncoding: 'ieee-p1363' }, fromBase64Url(sigB64Url));
    } catch {
      return false;
    }
  }
}

module.exports = { PcIdentityStore, toBase64Url, fromBase64Url, sha256Base64Url, computeSixDigitSas };
