'use strict';

const fs = require('fs');
const path = require('path');
const { VoiceIdService } = require('./service');
const { VoiceStore, voicesRootFor, OWNER, MAX_PEOPLE, DIM } = require('./store');
const { VoiceWorker, voiceWorkerLaunch, MAX_CHUNK_BYTES } = require('./worker');

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

function createVoiceIdService({ userDataDir, voicesRoot, broadcast, getOwnerName, onChange, ownerProvider, support } = {}) {
  const rootDir = voicesRoot || voicesRootFor(path.dirname(userDataDir || process.cwd()) === '.' ? (userDataDir || process.cwd()) : userDataDir);
  const service = new VoiceIdService({
    voicesRoot: rootDir,
    ownerProvider: ownerProvider || (() => {
      try {
        const profPath = path.join(userDataDir, 'user_profile.json');
        if (fs.existsSync(profPath)) {
          const data = JSON.parse(fs.readFileSync(profPath, 'utf8'));
          const id = String(data?.accountId || data?.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
          if (id) return id;
        }
      } catch {}
      return 'local';
    }),
    launch: () => voiceWorkerLaunch({ userDataDir: userDataDir || rootDir, baseEnv: process.env }),
    emit: broadcast,
    onChange,
    support: support || (async () => true),
  });
  // Preserve owner display name lookup when engine builds payload.
  const origForEngine = service.forEngine.bind(service);
  service.forEngine = (name) => {
    const resolved = name || (typeof getOwnerName === 'function' ? getOwnerName() : '');
    return origForEngine(resolved);
  };
  return service;
}

module.exports = {
  VoiceIdService,
  VoiceStore,
  VoiceWorker,
  voicesRootFor,
  voiceWorkerLaunch,
  createVoiceIdService,
  cosineSimilarity,
  OWNER,
  MAX_PEOPLE,
  DIM,
  MAX_CHUNK_BYTES,
};
