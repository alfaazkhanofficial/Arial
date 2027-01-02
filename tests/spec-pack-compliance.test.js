'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { RemoteFileInbox, MAX_FILE_BYTES } = require('../desktop/remote/file-inbox');
const { RemotePermissionGate, ALL_PERMISSION_SCOPES, DEFAULT_DEVICE_SCOPES } = require('../desktop/remote/permissions');
const { canonicalManifestBytes, verifySignedManifest } = require('../electron/services/arial-updater');
const { searchChatHistory, verifySpeakerSample } = require('../electron/main/ipc/v3128-handlers');

test('Spec Pack 9.3: Attachment 50 MiB byte-limit enforcement and executable rejection', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-spec-inbox-'));
  try {
    const inbox = new RemoteFileInbox({ inboxDir: tmp });
    // Reject > 50 MiB offer
    const bigOffer = inbox.startOffer({ transferId: 't-big', name: 'big.pdf', size: MAX_FILE_BYTES + 1, mime: 'application/pdf', sha256: '' });
    assert.equal(bigOffer.ok, false);

    // Reject executable attachments (.exe, .ps1, .bat)
    for (const bad of ['payload.exe', 'run.ps1', 'hack.bat']) {
      const res = inbox.startOffer({ transferId: `t-${bad}`, name: bad, size: 128, mime: 'application/octet-stream', sha256: '' });
      assert.equal(res.ok, false);
    }

    // Enforce actual bytes received even if client lies about size
    const data = Buffer.from('hello-pdf-data');
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    const okOffer = inbox.startOffer({ transferId: 't-ok', name: '../evil/doc.pdf', size: data.length, mime: 'application/pdf', sha256: sha });
    assert.equal(okOffer.ok, true);
    const overChunk = inbox.writeChunk('t-ok', 0, Buffer.alloc(data.length + 5, 65));
    assert.equal(overChunk.ok, false);
    assert.equal(overChunk.reason, 'size_exceeded');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Spec Pack 10: Per-operation permission scopes and fail-closed FaceLock', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-spec-perm-'));
  try {
    let locked = false;
    const gate = new RemotePermissionGate({ userDataDir: tmp, isFaceLocked: () => locked });
    assert.ok(ALL_PERMISSION_SCOPES.includes('computer.control'));
    assert.equal(DEFAULT_DEVICE_SCOPES.includes('computer.control'), false);

    // Device without computer.control scope is denied
    const denied = gate.evaluate({ deviceId: 'dev-1', action: 'open_app', scope: 'computer.control' });
    assert.equal(denied.allowed, false);
    assert.match(denied.reason, /computer\.control/);

    // Grant scope -> allowed
    gate.setDeviceScopes('dev-1', ['chat.send', 'computer.control']);
    const allowed = gate.evaluate({ deviceId: 'dev-1', action: 'open_app', scope: 'computer.control' });
    assert.equal(allowed.allowed, true);

    // FaceLock fails closed
    locked = true;
    const lockedRes = gate.evaluate({ deviceId: 'dev-1', action: 'open_app', scope: 'computer.control' });
    assert.equal(lockedRes.allowed, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Spec Pack 8.4: Signed update verification rejects tampered manifests, wrong hashes, and downgrades', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-spec-upd-'));
  try {
    const artifact = path.join(tmp, 'ARIAL-Setup-3.1.29.exe');
    const bytes = Buffer.from('mock-installer-payload');
    fs.writeFileSync(artifact, bytes);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');

    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
    const manifest = { version: '3.1.29', platform: 'win32', sha256, size: bytes.length, keyId: 'arial-release-1' };
    const sig = crypto.sign(null, canonicalManifestBytes(manifest), privateKey).toString('base64');

    const valid = verifySignedManifest({ manifest, signatureBase64: sig, publicKeyPem: pubPem, artifactPath: artifact, currentVersion: '3.1.28' });
    assert.equal(valid.ok, true);

    // Tampered version
    const tampered = verifySignedManifest({ manifest: { ...manifest, version: '3.1.99' }, signatureBase64: sig, publicKeyPem: pubPem, artifactPath: artifact, currentVersion: '3.1.28' });
    assert.equal(tampered.ok, false);
    assert.equal(tampered.reason, 'invalid_signature');

    // Downgrade rejected
    const down = verifySignedManifest({ manifest, signatureBase64: sig, publicKeyPem: pubPem, artifactPath: artifact, currentVersion: '3.1.30' });
    assert.equal(down.ok, false);
    assert.equal(down.reason, 'downgrade_rejected');

    // Hash mismatch rejected
    fs.writeFileSync(artifact, Buffer.from('corrupted'));
    const badHash = verifySignedManifest({ manifest, signatureBase64: sig, publicKeyPem: pubPem, artifactPath: artifact, currentVersion: '3.1.28' });
    assert.equal(badHash.ok, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Spec Pack 7.2 & 8.1: Grounded chat search and speaker recognition confidence thresholds', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arial-spec-voice-'));
  try {
    const chatsPath = path.join(tmp, 'chats.json');
    fs.writeFileSync(chatsPath, JSON.stringify([
      { id: 'c1', title: 'Project', updatedAt: 1000, messages: [{ id: 'm1', role: 'user', text: 'Deploy ARIAL 3.1.28', ts: 1000 }] },
    ]));
    const found = searchChatHistory(chatsPath, '3.1.28');
    assert.equal(found.length, 1);
    assert.equal(found[0].id, 'm1');
    assert.equal(searchChatHistory(chatsPath, 'nonexistent-xyz').length, 0);

    // Speaker recognition: Unknown when not enrolled or below threshold, Matched when close
    assert.equal(verifySpeakerSample({ enrolledProfile: null, embedding: [1, 0, 0, 0] }).state, 'unknown');
    assert.equal(verifySpeakerSample({ enrolledProfile: { embedding: [1, 0, 0, 0] }, embedding: [0, 0, 1, 0] }).state, 'unknown');
    const matched = verifySpeakerSample({ enrolledProfile: { embedding: [1, 0, 0, 0] }, embedding: [0.95, 0.1, 0, 0] });
    assert.equal(matched.state, 'matched');
    assert.equal(matched.recognized, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
