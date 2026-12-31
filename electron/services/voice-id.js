'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');
const voiceRuntime = require('./voice-runtime');

function toInt16Buffer(pcmInput) {
  if (Buffer.isBuffer(pcmInput)) return pcmInput;
  if (pcmInput instanceof ArrayBuffer) return Buffer.from(pcmInput);
  if (pcmInput instanceof Int16Array) return Buffer.from(pcmInput.buffer, pcmInput.byteOffset, pcmInput.byteLength);
  if (ArrayBuffer.isView(pcmInput)) return Buffer.from(pcmInput.buffer, pcmInput.byteOffset, pcmInput.byteLength);
  if (Array.isArray(pcmInput) && pcmInput.length > 0) {
    const first = Number(pcmInput[0]);
    if (Math.abs(first) <= 1.5 && pcmInput.some((v) => Math.abs(v) > 0 && Math.abs(v) <= 1.0)) {
      const out = Buffer.alloc(pcmInput.length * 2);
      for (let i = 0; i < pcmInput.length; i += 1) {
        const s = Math.max(-1, Math.min(1, Number(pcmInput[i]) || 0));
        out.writeInt16LE(s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), i * 2);
      }
      return out;
    }
    const out = Buffer.alloc(pcmInput.length * 2);
    for (let i = 0; i < pcmInput.length; i += 1) {
      out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(Number(pcmInput[i]) || 0))), i * 2);
    }
    return out;
  }
  return null;
}

function computePcmRms(buf) {
  if (!buf || buf.length < 2) return 0;
  const count = Math.floor(buf.length / 2);
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    const s = buf.readInt16LE(i * 2) / 32768;
    sum += s * s;
  }
  return Math.sqrt(sum / Math.max(1, count));
}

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

function createVoiceIdService({ userDataDir, broadcast, getOwnerName, onChange } = {}) {
  const profilePath = path.join(userDataDir, 'voice-id.json');
  let activeTrial = null;
  let _worker = null;
  let _workerReady = null;
  let _workerSeq = 0;
  const _workerPending = new Map();

  function _resolveWorkerScript() {
    const server = voiceRuntime.resolveServerScript();
    if (!server) return null;
    const w = path.join(path.dirname(server), 'voice_worker.py');
    return fs.existsSync(w) ? w : null;
  }

  function _stopWorker() {
    const w = _worker;
    _worker = null;
    _workerReady = null;
    for (const entry of _workerPending.values()) {
      clearTimeout(entry.timer);
      entry.resolve(null);
    }
    _workerPending.clear();
    if (w) {
      try { w.stdin.write(JSON.stringify({ cmd: 'quit' }) + '\n'); } catch {}
      try { w.kill(); } catch {}
    }
  }

  function _ensureWorker() {
    if (_worker && _workerReady) return _workerReady;
    const python = voiceRuntime.resolvePython();
    const script = _resolveWorkerScript();
    if (!python || !script) return Promise.resolve(false);
    _workerReady = new Promise((resolve) => {
      try {
        const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', PYTHONUNBUFFERED: '1' };
        delete env.PYTHONHOME;
        delete env.PYTHONPATH;
        const child = spawn(python, [script], { cwd: userDataDir, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        _worker = child;
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) { settled = true; resolve(false); }
        }, 15000);
        readline.createInterface({ input: child.stdout }).on('line', (line) => {
          let msg;
          try { msg = JSON.parse(line); } catch { return; }
          if (msg.event === 'ready') {
            if (!settled) { settled = true; clearTimeout(timer); resolve(true); }
          } else if (msg.event === 'error' && !settled) {
            settled = true; clearTimeout(timer); resolve(false);
          } else if (msg.event === 'result' && msg.id !== undefined) {
            const p = _workerPending.get(msg.id);
            if (p) {
              clearTimeout(p.timer);
              _workerPending.delete(msg.id);
              p.resolve(msg);
            }
          }
        });
        child.stderr.on('data', (chunk) => {
          const text = String(chunk || '').trim();
          if (text) console.warn('[VoiceID worker stderr]', text.slice(0, 400));
        });
        child.on('exit', () => {
          if (_worker === child) _stopWorker();
          if (!settled) { settled = true; clearTimeout(timer); resolve(false); }
        });
      } catch {
        resolve(false);
      }
    });
    return _workerReady;
  }

  async function extractOnnxEmbedding(pcmInput, rate = 16000) {
    const ok = await _ensureWorker();
    if (!ok || !_worker) return null;
    let buf = null;
    if (Buffer.isBuffer(pcmInput)) buf = pcmInput;
    else if (pcmInput instanceof ArrayBuffer) buf = Buffer.from(pcmInput);
    else if (ArrayBuffer.isView(pcmInput)) buf = Buffer.from(pcmInput.buffer, pcmInput.byteOffset, pcmInput.byteLength);
    else return null;
    if (!buf || buf.length < 3200) return null;
    const id = ++_workerSeq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        _workerPending.delete(id);
        resolve(null);
      }, 5000);
      _workerPending.set(id, { resolve, timer });
      try {
        _worker.stdin.write(JSON.stringify({ id, cmd: 'embed', pcm: buf.toString('base64'), rate: Number(rate) || 16000 }) + '\n');
      } catch {
        clearTimeout(timer);
        _workerPending.delete(id);
        resolve(null);
      }
    });
  }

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
    if (channel === 'voice-id:changed' && typeof onChange === 'function') {
      try { onChange(forEngine()); } catch {}
    }
  }

  function forEngine() {
    const store = loadStore();
    const p = store.owner;
    const hasOwnerVec = Array.isArray(p?.embedding) && p.embedding.length === 256;
    return {
      on: Boolean(p?.enabled && hasOwnerVec),
      unknown: p?.unknown || 'talk',
      owner: hasOwnerVec ? { name: cleanLabel(p.label, 'You'), embedding: p.embedding } : null,
      people: store.people
        .filter((person) => Array.isArray(person.embedding) && person.embedding.length === 256)
        .map((person) => ({
          id: person.id,
          name: person.name,
          relation: person.relation || 'family',
          canWork: person.canWork !== false,
          canKnow: Boolean(person.canKnow),
          embedding: person.embedding,
        })),
    };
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
    const trimmedName = name !== undefined && name !== null ? String(name).trim() : '';
    const isNewPerson = Boolean(relation && String(relation).toLowerCase() !== 'owner');
    const resolvedName = trimmedName
      ? trimmedName
      : !isNewPerson
        ? (resolveProfileOwnerName() || String(label || 'Owner'))
        : String(label || 'Person');
    activeTrial = {
      lesson,
      trial: String(trial || 'enroll'),
      label: resolvedName,
      relation: String(relation || (isNewPerson ? 'family' : 'owner')),
      isNewPerson,
      secs: Math.max(1, Number(secs) || 4),
      vectors: [],
      pcmChunks: [],
      pcmBytes: 0,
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

  async function audio({ lesson, pcm, rate = 16000 } = {}) {
    if (!activeTrial) return { ok: false, error: 'no_active_trial' };
    if (lesson && activeTrial.lesson && lesson !== activeTrial.lesson) {
      return { ok: false, error: 'stale_lesson' };
    }
    const chunkBuf = toInt16Buffer(pcm);
    if (!chunkBuf || chunkBuf.length < 64) {
      return { ok: true, accepted: false, reason: 'silence_or_short', frames: activeTrial.vectors.length };
    }
    const chunkRms = computePcmRms(chunkBuf);
    activeTrial.pcmChunks.push(chunkBuf);
    activeTrial.pcmBytes += chunkBuf.length;

    const minWindowBytes = Math.max(8000, Math.round((Number(rate) || 16000) * 0.5) * 2);
    if (activeTrial.pcmBytes < minWindowBytes) {
      if (chunkRms >= 0.002) {
        emit('voice-id:teach', {
          lesson: activeTrial.lesson,
          phase: 'hearing',
          secs: Number(Math.min(activeTrial.secs * 0.9, (Date.now() - activeTrial.startedAt) / 1000).toFixed(2)),
          need: activeTrial.secs,
          progress: Math.min(0.95, activeTrial.vectors.length / 4),
          level: Math.min(1, chunkRms * 10),
          speaking: true,
          learned: false,
        });
      }
      return { ok: true, accepted: true, buffered: true, frames: activeTrial.vectors.length };
    }

    const windowBuf = Buffer.concat(activeTrial.pcmChunks, activeTrial.pcmBytes);
    activeTrial.pcmChunks = [];
    activeTrial.pcmBytes = 0;

    const onnxRes = await extractOnnxEmbedding(windowBuf, rate);
    const vec = onnxRes && onnxRes.ok && onnxRes.accepted && Array.isArray(onnxRes.vector)
      ? onnxRes.vector
      : (onnxRes && onnxRes.ok && !onnxRes.accepted ? null : extractPcmEmbedding(windowBuf));
    if (!vec) {
      emit('voice-id:teach', {
        lesson: activeTrial.lesson,
        phase: 'hearing',
        secs: Number(Math.min(activeTrial.secs * 0.9, activeTrial.vectors.length * 0.45).toFixed(2)),
        need: activeTrial.secs,
        progress: Math.min(0.95, activeTrial.vectors.length / 4),
        level: Math.min(1, Math.max(0.05, chunkRms * 8)),
        speaking: chunkRms >= 0.002,
        learned: false,
      });
      return { ok: true, accepted: false, reason: 'silence_or_short', frames: activeTrial.vectors.length };
    }
    // Never mix incompatible embedding dimensions (e.g. 256-dim ONNX vs 16-dim fallback), which produces NaN.
    if (activeTrial.vectors.length > 0 && vec.length !== activeTrial.vectors[0].length) {
      return { ok: true, accepted: false, reason: 'dimension_mismatch', frames: activeTrial.vectors.length };
    }
    activeTrial.vectors.push(vec);
    const minFrames = 4;
    const elapsedMs = Date.now() - activeTrial.startedAt;
    const progress = Math.min(1, Math.min(activeTrial.vectors.length / minFrames, elapsedMs / 2200));
    const heardSecs = Math.min(activeTrial.secs, progress * activeTrial.secs);

    if (activeTrial.trial === 'verify') {
      const profile = loadProfile();
      if (!profile || !Array.isArray(profile.embedding)) {
        return { ok: true, matched: false, confidence: 0, reason: 'not_enrolled' };
      }
      if (vec.length !== profile.embedding.length) {
        return { ok: true, accepted: true, matched: false, confidence: 0, reason: 'dimension_mismatch', rate };
      }
      const score = cosineSimilarity(vec, profile.embedding);
      const threshold = profile.embedding.length === 256 ? 0.45 : 0.82;
      return { ok: true, accepted: true, matched: score >= threshold, confidence: Number(score.toFixed(4)), rate };
    }
    const isDone = activeTrial.vectors.length >= minFrames && elapsedMs >= 2200;
    let learnedId = null;
    if (isDone) {
      if (activeTrial.isNewPerson && activeTrial.label && activeTrial.label !== 'Owner') {
        const dims = activeTrial.vectors[0].length;
        const avg = new Array(dims).fill(0);
        for (const v of activeTrial.vectors) {
          for (let i = 0; i < dims; i += 1) avg[i] += Number(v[i]) || 0;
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
        const existingOwner = loadProfile();
        set({
          label: cleanLabel(activeTrial.label, 'You'),
          enabled: true,
          unknown: existingOwner?.unknown || 'talk',
        });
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

  function set({ label, enabled, on, unknown } = {}) {
    const existing = loadProfile();
    const isSettingsOnlyUpdate = Boolean(existing) && (on !== undefined || unknown !== undefined) && (!activeTrial || activeTrial.trial !== 'enroll' || activeTrial.vectors.length < 4);
    if (!activeTrial || !activeTrial.vectors.length || isSettingsOnlyUpdate) {
      if (!existing) {
        return { ok: false, error: 'not_enrolled', status: status(), ...status() };
      }
      const hasExplicitToggle = on !== undefined || enabled !== undefined;
      const nextEnabled = hasExplicitToggle ? Boolean(on !== undefined ? on : enabled) : Boolean(existing.enabled);
      const next = {
        ...existing,
        label: cleanLabel(label && label !== 'Owner' ? label : existing.label, 'You'),
        enabled: nextEnabled,
        unknown: unknown !== undefined ? String(unknown) : (existing.unknown || 'talk'),
        updatedAt: new Date().toISOString(),
      };
      saveProfile(next);
      const st = status();
      emit('voice-id:changed', st);
      return { ok: true, status: st, ...st };
    }
    const nextEnabled = on !== undefined ? Boolean(on) : (enabled !== undefined ? Boolean(enabled) : true);
    const dims = activeTrial.vectors[0].length;
    const avg = new Array(dims).fill(0);
    let count = 0;
    for (const v of activeTrial.vectors) {
      if (!Array.isArray(v) || v.length !== dims) continue;
      for (let i = 0; i < dims; i += 1) avg[i] += Number(v[i]) || 0;
      count += 1;
    }
    const norm = Math.sqrt(avg.reduce((s, x) => s + x * x, 0));
    const embedding = norm > 0 ? avg.map((x) => x / norm) : avg;
    const chosenLabel = (label && !/^owner$/i.test(String(label).trim())) ? label : (activeTrial.label || label);
    saveProfile({
      version: 1,
      label: cleanLabel(chosenLabel, 'You'),
      enabled: nextEnabled,
      unknown: unknown !== undefined ? String(unknown) : (existing?.unknown || 'talk'),
      embedding,
      frames: count || activeTrial.vectors.length,
      updatedAt: new Date().toISOString(),
    });
    activeTrial = null;
    _stopWorker();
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
      _stopWorker();
    }
    return { ok: true };
  }

  return { status, support, prepare, begin, audio, set, change, forget, cancel, close: _stopWorker, forEngine, extractPcmEmbedding, cosineSimilarity };
}

module.exports = { createVoiceIdService, extractPcmEmbedding, cosineSimilarity };
