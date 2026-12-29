'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function extractPcmEmbedding(pcmInput, bands = 16) {
  let samples;
  if (Buffer.isBuffer(pcmInput)) {
    const count = Math.floor(pcmInput.length / 2);
    samples = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      samples[i] = pcmInput.readInt16LE(i * 2) / 32768;
    }
  } else if (pcmInput instanceof ArrayBuffer) {
    const buf = Buffer.from(pcmInput);
    const count = Math.floor(buf.length / 2);
    samples = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      samples[i] = buf.readInt16LE(i * 2) / 32768;
    }
  } else if (pcmInput instanceof Int16Array) {
    samples = new Float32Array(pcmInput.length);
    for (let i = 0; i < pcmInput.length; i += 1) {
      samples[i] = pcmInput[i] / 32768;
    }
  } else if (pcmInput instanceof Uint8Array) {
    const buf = Buffer.from(pcmInput.buffer, pcmInput.byteOffset, pcmInput.byteLength);
    const count = Math.floor(buf.length / 2);
    samples = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      samples[i] = buf.readInt16LE(i * 2) / 32768;
    }
  } else if (pcmInput instanceof Float32Array || Array.isArray(pcmInput)) {
    samples = Float32Array.from(pcmInput, Number);
    let maxAbs = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const a = Math.abs(samples[i]);
      if (a > maxAbs) maxAbs = a;
    }
    if (maxAbs > 1.5) {
      for (let i = 0; i < samples.length; i += 1) {
        samples[i] /= 32768;
      }
    }
  } else {
    return null;
  }
  if (!samples || samples.length < bands * 4) return null;

  const vec = new Array(bands).fill(0);
  const segLen = Math.floor(samples.length / bands);
  let totalEnergy = 0;
  for (let b = 0; b < bands; b += 1) {
    let e = 0;
    let zcr = 0;
    const start = b * segLen;
    for (let i = start; i < start + segLen; i += 1) {
      const s = samples[i];
      e += s * s;
      if (i > start && (samples[i - 1] >= 0) !== (s >= 0)) zcr += 1;
    }
    const rms = Math.sqrt(e / segLen);
    const zcrRate = zcr / segLen;
    vec[b] = rms * 0.7 + zcrRate * 0.3;
    totalEnergy += rms;
  }
  if (totalEnergy / bands < 0.0025) return null;
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  return norm > 0 ? vec.map((v) => v / norm) : null;
}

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
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d > 0 ? dot / d : 0;
}

function createVoiceIdService({ userDataDir, broadcast, getOwnerName } = {}) {
  const profilePath = path.join(userDataDir, 'voice-id.json');
  let activeTrial = null;

  function resolveProfileOwnerName() {
    if (typeof getOwnerName === 'function') {
      try {
        const n = String(getOwnerName() || '').trim();
        if (n && n.toLowerCase() !== 'rajpoot') return n;
      } catch {}
    }
    try {
      const p = path.join(userDataDir, 'user_profile.json');
      if (fs.existsSync(p)) {
        const data = JSON.parse(fs.readFileSync(p, 'utf8'));
        const n = String(data?.name || '').trim();
        if (n && n.toLowerCase() !== 'rajpoot') return n;
      }
    } catch {}
    return '';
  }

  function cleanLabel(rawLabel, fallback = 'You') {
    const s = String(rawLabel || '').trim();
    if (!s || /^rajpoot$/i.test(s) || /^owner$/i.test(s)) {
      return resolveProfileOwnerName() || fallback;
    }
    return s;
  }

  function emit(channel, payload) {
    if (typeof broadcast === 'function') {
      try { broadcast(channel, payload); } catch {}
    }
  }

  function loadStore() {
    try {
      if (!fs.existsSync(profilePath)) return { owner: null, people: [] };
      const parsed = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
      if (parsed && parsed.owner !== undefined) {
        return {
          owner: parsed.owner || null,
          people: Array.isArray(parsed.people) ? parsed.people : [],
        };
      }
      if (parsed && Array.isArray(parsed.embedding)) {
        return { owner: parsed, people: [] };
      }
      return { owner: null, people: [] };
    } catch {
      return { owner: null, people: [] };
    }
  }

  function loadProfile() {
    return loadStore().owner;
  }

  function saveStore(store) {
    fs.mkdirSync(path.dirname(profilePath), { recursive: true });
    fs.writeFileSync(profilePath, JSON.stringify(store, null, 2), 'utf8');
  }

  function saveProfile(profile) {
    const store = loadStore();
    store.owner = profile;
    saveStore(store);
  }

  function status() {
    const store = loadStore();
    const p = store.owner;
    const ownerDisplayName = p ? cleanLabel(p.label, 'You') : '';
    const people = store.people.map((person) => ({
      id: person.id,
      name: person.name,
      relation: person.relation || 'family',
      canWork: person.canWork !== false,
      canKnow: Boolean(person.canKnow),
      enrolled: true,
    }));
    return {
      ok: true,
      supported: true,
      ready: true,
      live: true,
      can: true,
      canWork: true,
      canKnow: true,
      on: Boolean(p?.enabled),
      unknown: p?.unknown || 'talk',
      seen: true,
      room: (p ? 1 : 0) + people.length,
      enrolled: Boolean(p),
      enabled: Boolean(p?.enabled),
      label: ownerDisplayName,
      people,
      owner: p ? { id: 'owner', name: ownerDisplayName, enrolled: true } : null,
      updatedAt: p?.updatedAt || null,
      trialActive: Boolean(activeTrial),
    };
  }

  function support() {
    return {
      ok: true,
      supported: true,
      ready: true,
      canWork: true,
      canKnow: true,
      mode: 'pcm-spectral-v1',
    };
  }

  function prepare() {
    return { ok: true, ready: true };
  }

  function begin({ secs = 4, trial = 'enroll', label = 'Owner', name, relation } = {}) {
    const lesson = crypto.randomUUID();
    const isOwner = !relation || relation === 'owner';
    const resolvedName = name
      ? String(name).trim()
      : isOwner
        ? (resolveProfileOwnerName() || String(label || 'Owner'))
        : String(label || 'Person');
    activeTrial = {
      lesson,
      trial: String(trial || 'enroll'),
      label: resolvedName,
      relation: String(relation || (name && !/^owner$/i.test(resolvedName) ? 'owner' : 'owner')),
      isNewPerson: Boolean(relation && relation !== 'owner'),
      secs: Math.max(1, Number(secs) || 4),
      vectors: [],
      startedAt: Date.now(),
    };
    emit('voice-id:teach', {
      lesson,
      phase: 'hearing',
      secs: 0,
      need: activeTrial.secs,
      progress: 0,
      level: 0,
      speaking: false,
      learned: false,
    });
    return { ok: true, lesson, trial: activeTrial.trial, secs: activeTrial.secs };
  }

  function audio({ lesson, pcm, rate = 16000 } = {}) {
    if (!activeTrial) return { ok: false, error: 'no_active_trial' };
    if (lesson && activeTrial.lesson && lesson !== activeTrial.lesson) {
      return { ok: false, error: 'stale_lesson' };
    }
    const vec = extractPcmEmbedding(pcm);
    const elapsedSec = Math.max(0, (Date.now() - activeTrial.startedAt) / 1000);
    if (!vec) {
      emit('voice-id:teach', {
        lesson: activeTrial.lesson,
        phase: 'hearing',
        secs: Number(Math.min(activeTrial.secs * 0.9, activeTrial.vectors.length * 0.12).toFixed(2)),
        need: activeTrial.secs,
        progress: Math.min(0.95, activeTrial.vectors.length / 8),
        level: 0.05,
        speaking: false,
        learned: false,
      });
      return { ok: true, accepted: false, reason: 'silence_or_short', frames: activeTrial.vectors.length };
    }
    activeTrial.vectors.push(vec);
    const minFrames = 35;
    const elapsedMs = Date.now() - activeTrial.startedAt;
    const progress = Math.min(1, Math.min(activeTrial.vectors.length / minFrames, elapsedMs / 2000));
    const heardSecs = Math.min(activeTrial.secs, progress * activeTrial.secs);

    if (activeTrial.trial === 'verify') {
      const profile = loadProfile();
      if (!profile) return { ok: true, matched: false, confidence: 0, reason: 'not_enrolled' };
      const score = cosineSimilarity(vec, profile.embedding);
      return { ok: true, accepted: true, matched: score >= 0.82, confidence: Number(score.toFixed(4)), rate };
    }
    const isDone = activeTrial.vectors.length >= minFrames && elapsedMs >= 2000;
    let learnedId = null;
    if (isDone) {
      if (activeTrial.isNewPerson && activeTrial.label && activeTrial.label !== 'Owner') {
        const dims = activeTrial.vectors[0].length;
        const avg = new Array(dims).fill(0);
        for (const v of activeTrial.vectors) {
          for (let i = 0; i < dims; i += 1) avg[i] += v[i];
        }
        const norm = Math.sqrt(avg.reduce((s, x) => s + x * x, 0));
        const embedding = norm > 0 ? avg.map((x) => x / norm) : avg;
        const store = loadStore();
        learnedId = crypto.randomUUID();
        store.people.push({
          id: learnedId,
          name: activeTrial.label,
          relation: activeTrial.relation || 'family',
          canWork: false,
          canKnow: false,
          embedding,
          updatedAt: new Date().toISOString(),
        });
        saveStore(store);
        const st = status();
        emit('voice-id:changed', st);
        activeTrial = null;
      } else {
        learnedId = 'owner';
        set({ label: cleanLabel(activeTrial.label, 'You'), enabled: true });
      }
    }
    emit('voice-id:teach', {
      lesson: activeTrial ? activeTrial.lesson : lesson,
      phase: isDone ? 'done' : 'hearing',
      secs: Number(heardSecs.toFixed(2)),
      need: activeTrial ? activeTrial.secs : 4,
      progress,
      level: Math.min(1, vec.reduce((a, b) => a + b, 0) / vec.length),
      speaking: true,
      learned: isDone,
      ...(learnedId ? { id: learnedId } : {}),
    });
    return { ok: true, accepted: true, frames: activeTrial ? activeTrial.vectors.length : minFrames, progress, rate };
  }

  function set({ label = 'Owner', enabled = true, on, unknown } = {}) {
    const nextEnabled = on !== undefined ? Boolean(on) : Boolean(enabled);
    if (!activeTrial || !activeTrial.vectors.length) {
      const existing = loadProfile();
      if (!existing) {
        if (on !== undefined || unknown !== undefined) {
          saveProfile({
            version: 1,
            label: cleanLabel(label, 'You'),
            enabled: nextEnabled,
            unknown: unknown || 'talk',
            embedding: [],
            frames: 0,
            updatedAt: new Date().toISOString(),
          });
          return { ok: true, status: status(), ...status() };
        }
        return { ok: false, error: 'no_audio_captured' };
      }
      const next = {
        ...existing,
        label: cleanLabel(label || existing.label, 'You'),
        enabled: nextEnabled,
        unknown: unknown !== undefined ? String(unknown) : (existing.unknown || 'talk'),
        updatedAt: new Date().toISOString(),
      };
      saveProfile(next);
      return { ok: true, status: status(), ...status() };
    }
    const dims = activeTrial.vectors[0].length;
    const avg = new Array(dims).fill(0);
    for (const v of activeTrial.vectors) {
      for (let i = 0; i < dims; i += 1) avg[i] += v[i];
    }
    const norm = Math.sqrt(avg.reduce((s, x) => s + x * x, 0));
    const embedding = norm > 0 ? avg.map((x) => x / norm) : avg;
    saveProfile({
      version: 1,
      label: cleanLabel(label || activeTrial.label, 'You'),
      enabled: nextEnabled,
      unknown: unknown || 'talk',
      embedding,
      frames: activeTrial.vectors.length,
      updatedAt: new Date().toISOString(),
    });
    activeTrial = null;
    const st = status();
    emit('voice-id:changed', st);
    return { ok: true, status: st, ...st };
  }

  function change({ id, label, name, relation, enabled, on, unknown, canWork, canKnow } = {}) {
    const store = loadStore();
    if (id && id !== 'owner') {
      const idx = store.people.findIndex((x) => x.id === id);
      if (idx < 0) return { ok: false, error: 'not_found' };
      store.people[idx] = {
        ...store.people[idx],
        name: String(name || label || store.people[idx].name),
        relation: relation !== undefined ? String(relation) : store.people[idx].relation,
        canWork: canWork !== undefined ? Boolean(canWork) : (store.people[idx].canWork !== false),
        canKnow: canKnow !== undefined ? Boolean(canKnow) : Boolean(store.people[idx].canKnow),
        updatedAt: new Date().toISOString(),
      };
      saveStore(store);
      const st = status();
      emit('voice-id:changed', st);
      return { ok: true, status: st, ...st };
    }
    const existing = store.owner;
    if (!existing) return { ok: false, error: 'not_enrolled' };
    const next = {
      ...existing,
      label: (name !== undefined || label !== undefined) ? cleanLabel(name || label, existing.label) : cleanLabel(existing.label),
      enabled: (on !== undefined || enabled !== undefined) ? Boolean(on !== undefined ? on : enabled) : existing.enabled,
      unknown: unknown !== undefined ? String(unknown) : (existing.unknown || 'talk'),
      updatedAt: new Date().toISOString(),
    };
    saveProfile(next);
    const st = status();
    emit('voice-id:changed', st);
    return { ok: true, status: st, ...st };
  }

  function forget({ id } = {}) {
    activeTrial = null;
    if (id && id !== 'owner') {
      const store = loadStore();
      store.people = store.people.filter((x) => x.id !== id);
      saveStore(store);
    } else if (fs.existsSync(profilePath)) {
      fs.unlinkSync(profilePath);
    }
    const st = status();
    emit('voice-id:changed', st);
    return { ok: true, status: st, ...st };
  }

  function cancel({ lesson } = {}) {
    if (!lesson || !activeTrial || activeTrial.lesson === lesson) {
      activeTrial = null;
    }
    return { ok: true };
  }

  return { status, support, prepare, begin, audio, set, change, forget, cancel, extractPcmEmbedding, cosineSimilarity };
}

module.exports = { createVoiceIdService, extractPcmEmbedding, cosineSimilarity };
