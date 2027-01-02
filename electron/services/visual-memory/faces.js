'use strict';

// ═══════════════════════════════════════════════════════════════
//  FaceStore — Atomic enrolled faces & multi-template cosine matching
// ═══════════════════════════════════════════════════════════════

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../file-memory/store');

const DEFAULT_THRESHOLD = 0.5;
const MARGIN_THRESHOLD = 0.3;

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = Number(a[i]) || 0;
    const y = Number(b[i]) || 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function normalizeTemplates({ embedding, templates }) {
  const list = [];
  if (Array.isArray(templates) && templates.length > 0) {
    for (const item of templates) {
      const vec = Array.isArray(item) ? item : (item?.embedding || item?.vector || item?.descriptor);
      if (Array.isArray(vec) && vec.length >= 4) {
        list.push(vec.map((x) => Number(x) || 0));
      }
    }
  }
  if (!list.length && Array.isArray(embedding) && embedding.length >= 4) {
    list.push(embedding.map((x) => Number(x) || 0));
  }
  return list;
}

class FaceStore {
  constructor({ rootDir, now = () => Date.now(), log = () => {} } = {}) {
    if (!rootDir) throw new Error('FaceStore: rootDir is required');
    this.rootDir = path.resolve(rootDir);
    this.now = now;
    this.log = log;
    this._cache = null;
  }

  filePath() {
    return path.join(this.rootDir, 'faces.json');
  }

  photoPath(fileName) {
    return path.join(this.rootDir, path.basename(String(fileName || '')));
  }

  ensure() {
    fs.mkdirSync(this.rootDir, { recursive: true });
    return this;
  }

  _read() {
    const file = this.filePath();
    if (!fs.existsSync(file)) return [];
    let stat;
    try { stat = fs.statSync(file); } catch {
      this._cache = null;
      return [];
    }
    if (this._cache && this._cache.file === file && this._cache.mtimeMs === stat.mtimeMs) {
      return this._cache.people;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const raw = Array.isArray(parsed)
        ? parsed
        : (parsed && typeof parsed === 'object' && Array.isArray(parsed.people) ? parsed.people : []);
      const people = raw.filter((p) => p && typeof p === 'object' && p.id);
      this._cache = { file, mtimeMs: stat.mtimeMs, people };
      return people;
    } catch {
      this._cache = null;
      return [];
    }
  }

  _write(people) {
    this.ensure();
    const payload = JSON.stringify({ version: 1, people }, null, 2);
    writeAtomic(this.filePath(), `${payload}\n`);
    this._cache = null;
  }

  _publicFace(face) {
    const { templates, embedding, ...rest } = face;
    const tpls = Array.isArray(templates) && templates.length
      ? templates
      : (Array.isArray(embedding) ? [embedding] : []);
    return {
      ...rest,
      templateCount: tpls.length,
      hasEmbedding: tpls.length > 0,
    };
  }

  hasFaces() {
    return this._read().length > 0;
  }

  status() {
    const list = this._read();
    const faces = list.map((f) => this._publicFace(f));
    const owner = faces.find((f) => f.relation === 'self') || faces[0] || null;
    const self = owner
      ? {
          id: owner.id,
          name: owner.name,
          since: owner.createdAt,
          photo: Boolean(owner.photoFile || owner.photo),
        }
      : null;
    return {
      ok: true,
      self,
      hasFace: Boolean(owner),
      face: owner,
      enrolledCount: faces.length,
      faces,
    };
  }

  enroll({ name = '', relation = '', embedding = [], templates, photoBuffer = null, ext = 'jpg', memory = '' } = {}) {
    const normalizedTpls = normalizeTemplates({ embedding, templates });
    if (!normalizedTpls.length) {
      return { ok: false, error: 'invalid_embedding' };
    }

    const rawName = String(name || '').trim();
    const cleanName = rawName || 'My face';
    const existing = this._read();
    const duplicateNamed = rawName
      ? existing.findIndex((f) => String(f.name || '').trim().toLowerCase() === cleanName.toLowerCase())
      : -1;

    this.ensure();
    const id = crypto.randomUUID();
    let photoFile = '';
    if (Buffer.isBuffer(photoBuffer) && photoBuffer.length > 0) {
      photoFile = `${id}.${ext}`;
      const tmp = path.join(this.rootDir, `.${photoFile}.tmp-${process.pid}`);
      fs.writeFileSync(tmp, photoBuffer);
      fs.renameSync(tmp, this.photoPath(photoFile));
    }

    if (duplicateNamed >= 0 && existing[duplicateNamed]?.photoFile) {
      try { fs.unlinkSync(this.photoPath(existing[duplicateNamed].photoFile)); } catch {}
    }

    const nowIso = new Date(this.now()).toISOString();
    const record = {
      id,
      name: cleanName,
      relation: String(relation || (duplicateNamed === -1 && existing.length === 0 ? 'self' : '')),
      templates: normalizedTpls,
      embedding: normalizedTpls[0],
      photo: Boolean(photoFile),
      photoFile,
      memory: String(memory || ''),
      createdAt: duplicateNamed >= 0 ? existing[duplicateNamed].createdAt : nowIso,
      updatedAt: nowIso,
    };

    const next = duplicateNamed >= 0
      ? existing.map((f, i) => (i === duplicateNamed ? record : f))
      : [record, ...existing];

    try {
      this._write(next);
    } catch (err) {
      this.log('error', `[Faces] save nakaam: ${err?.message || err}`);
      return { ok: false, reason: 'save_failed' };
    }

    return {
      ...this.status(),
      ok: true,
      face: this._publicFace(record),
    };
  }

  _bestMatch(vec, people, threshold) {
    let best = null;
    let bestScore = -1;
    let secondScore = -1;
    for (const face of people) {
      const tpls = Array.isArray(face.templates) && face.templates.length
        ? face.templates
        : (Array.isArray(face.embedding) ? [face.embedding] : []);
      let faceMax = -1;
      for (const t of tpls) {
        const s = cosineSimilarity(vec, t);
        if (s > faceMax) faceMax = s;
      }
      if (faceMax > bestScore) {
        secondScore = bestScore;
        bestScore = faceMax;
        best = face;
      } else if (faceMax > secondScore) {
        secondScore = faceMax;
      }
    }
    const clearMargin = people.length <= 1 || secondScore < 0 || (bestScore - secondScore) >= 0.08 || bestScore >= 0.78;
    const matched = Boolean(best && bestScore >= threshold && clearMargin);
    return { matched, best, bestScore };
  }

  identify({ frames, embedding = [], threshold = DEFAULT_THRESHOLD } = {}) {
    const people = this._read();
    if (!people.length) {
      return { ok: true, enrolled: false, known: [], unknown: 0, unclear: 0, faces: 0, matched: false, score: 0, face: null };
    }
    const thresh = Number.isFinite(Number(threshold)) ? Number(threshold) : DEFAULT_THRESHOLD;

    if (Array.isArray(frames)) {
      const knownSet = new Set();
      let unknown = 0;
      let unclear = 0;
      for (const frame of frames) {
        const vec = Array.isArray(frame) ? frame : (frame?.embedding || frame?.vector || frame?.descriptor);
        if (!Array.isArray(vec) || vec.length < 4) {
          unclear += 1;
          continue;
        }
        const { matched, best } = this._bestMatch(vec, people, thresh);
        if (matched && best) knownSet.add(best.name);
        else unknown += 1;
      }
      const known = [...knownSet];
      return { ok: true, enrolled: true, known, unknown, unclear, faces: people.length, matched: known.length > 0 };
    }

    if (!Array.isArray(embedding) || embedding.length < 4) {
      return { ok: false, enrolled: true, known: [], unknown: 0, unclear: 1, faces: people.length, matched: false, error: 'invalid_embedding' };
    }
    const { matched, best, bestScore } = this._bestMatch(embedding, people, thresh);
    return {
      ok: true,
      enrolled: true,
      known: matched ? [best.name] : [],
      unknown: matched ? 0 : 1,
      unclear: 0,
      faces: people.length,
      matched,
      score: Number(Math.max(0, bestScore).toFixed(4)),
      face: matched ? { id: best.id, name: best.name } : null,
    };
  }

  rename({ id = '', name = '' } = {}) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return { ok: false, error: 'missing_name' };
    const people = this._read();
    if (!people.length) return { ok: false, error: 'not_found' };
    const idx = id ? people.findIndex((f) => f.id === id) : 0;
    if (idx < 0) return { ok: false, error: 'not_found' };
    people[idx] = { ...people[idx], name: cleanName, updatedAt: new Date(this.now()).toISOString() };
    this._write(people);
    return { ok: true, face: { id: people[idx].id, name: cleanName } };
  }

  forget({ id = '' } = {}) {
    const people = this._read();
    if (!id) {
      for (const f of people) {
        if (f?.photoFile) {
          try { fs.unlinkSync(this.photoPath(f.photoFile)); } catch {}
        }
      }
      this._write([]);
      return { ok: true };
    }
    const target = people.find((f) => f.id === id);
    if (target?.photoFile) {
      try { fs.unlinkSync(this.photoPath(target.photoFile)); } catch {}
    }
    this._write(target ? people.filter((f) => f.id !== target.id) : people);
    return { ok: true };
  }

  getPhotoRecord({ id = '' } = {}) {
    const people = this._read();
    const target = id ? people.find((f) => f.id === id) : people[0];
    if (!target || !target.photoFile) return null;
    const fullPath = this.photoPath(target.photoFile);
    if (!fs.existsSync(fullPath)) return null;
    return { face: target, fullPath };
  }
}

module.exports = {
  FaceStore,
  cosineSimilarity,
  DEFAULT_THRESHOLD,
  MARGIN_THRESHOLD,
};
