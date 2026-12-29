'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = Number(a[i]) || 0;
    const vb = Number(b[i]) || 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function createVisualMemoryService({ userDataDir, openExternalPath, broadcast } = {}) {
  const baseDir = path.join(userDataDir, 'visual_memories');
  const photosIndexPath = path.join(baseDir, 'index.json');
  const facesIndexPath = path.join(baseDir, 'faces.json');
  const facesDir = path.join(baseDir, 'faces');

  function ensureDirs() {
    fs.mkdirSync(baseDir, { recursive: true });
    fs.mkdirSync(facesDir, { recursive: true });
  }

  function readJsonArray(file) {
    try {
      if (!fs.existsSync(file)) return [];
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeJsonArray(file, arr) {
    ensureDirs();
    fs.writeFileSync(file, JSON.stringify(arr, null, 2), 'utf8');
  }

  function status() {
    const photos = readJsonArray(photosIndexPath);
    const faces = readJsonArray(facesIndexPath);
    return {
      ok: true,
      dir: baseDir,
      photoCount: photos.length,
      faceCount: faces.length,
    };
  }

  function listPhotos({ query = '', tag = '', person = '' } = {}) {
    const q = String(query || '').trim().toLowerCase();
    const t = String(tag || '').trim().toLowerCase();
    const p = String(person || '').trim().toLowerCase();
    const items = readJsonArray(photosIndexPath).filter((item) => {
      const hay = `${item.title || ''} ${item.story || item.description || ''} ${item.feeling || ''} ${(item.people || []).join(' ')} ${(item.tags || []).join(' ')}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (t && !(item.tags || []).some((x) => String(x).toLowerCase() === t)) return false;
      if (p && !(item.people || []).some((x) => String(x).toLowerCase() === p)) return false;
      return true;
    });
    return { ok: true, photos: items };
  }

  function thumbnail({ id = '' } = {}) {
    const items = readJsonArray(photosIndexPath);
    const item = items.find((i) => i.id === id);
    if (!item || !item.fileName) return { ok: false, error: 'not_found' };
    const imgPath = path.join(baseDir, item.fileName);
    if (!fs.existsSync(imgPath)) return { ok: false, error: 'file_missing' };
    const b64 = fs.readFileSync(imgPath).toString('base64');
    return {
      ok: true,
      id: item.id,
      dataUrl: `data:${item.mimeType || 'image/png'};base64,${b64}`,
    };
  }

  function savePhoto({ image = '', title = '', story = '', people = [], feeling = '', tags = [], mimeType = 'image/png' } = {}) {
    ensureDirs();
    const id = crypto.randomUUID();
    const ext = /jpe?g/i.test(mimeType) ? 'jpg' : /webp/i.test(mimeType) ? 'webp' : 'png';
    const fileName = `${id}.${ext}`;
    if (image) {
      const raw = String(image).replace(/^data:[^;]+;base64,/, '');
      fs.writeFileSync(path.join(baseDir, fileName), Buffer.from(raw, 'base64'));
    }
    const now = new Date().toISOString();
    const entry = {
      id,
      fileName: image ? fileName : '',
      imagePath: image ? path.join(baseDir, fileName) : '',
      title: String(title || '').trim() || 'Visual Memory',
      story: String(story || '').trim(),
      people: Array.isArray(people) ? people.map((x) => String(x).trim()).filter(Boolean) : [],
      feeling: String(feeling || '').trim(),
      tags: Array.isArray(tags) ? tags.map((x) => String(x).trim()).filter(Boolean) : [],
      mimeType,
      createdAt: now,
      updatedAt: now,
    };
    const items = readJsonArray(photosIndexPath);
    items.unshift(entry);
    writeJsonArray(photosIndexPath, items);
    return { ok: true, photo: entry };
  }

  function updatePhoto({ id = '', title, story, people, feeling, tags } = {}) {
    const items = readJsonArray(photosIndexPath);
    const idx = items.findIndex((i) => i.id === id);
    if (idx < 0) return { ok: false, error: 'not_found' };
    const cur = items[idx];
    const next = {
      ...cur,
      title: title !== undefined ? String(title).trim() || cur.title : cur.title,
      story: story !== undefined ? String(story).trim() : cur.story || '',
      people: Array.isArray(people) ? people.map((x) => String(x).trim()).filter(Boolean) : cur.people || [],
      feeling: feeling !== undefined ? String(feeling).trim() : cur.feeling || '',
      tags: Array.isArray(tags) ? tags.map((x) => String(x).trim()).filter(Boolean) : cur.tags || [],
      updatedAt: new Date().toISOString(),
    };
    items[idx] = next;
    writeJsonArray(photosIndexPath, items);
    return { ok: true, photo: next };
  }

  function forgetPhoto({ id = '' } = {}) {
    const items = readJsonArray(photosIndexPath);
    const target = items.find((i) => i.id === id);
    if (target?.fileName) {
      try { fs.unlinkSync(path.join(baseDir, target.fileName)); } catch {}
    }
    writeJsonArray(photosIndexPath, items.filter((i) => i.id !== id));
    return { ok: true };
  }

  async function openPhoto({ id = '' } = {}) {
    const items = readJsonArray(photosIndexPath);
    const target = items.find((i) => i.id === id);
    const targetPath = target?.imagePath || baseDir;
    if (typeof openExternalPath === 'function') {
      await openExternalPath(targetPath);
    }
    return { ok: true, path: targetPath };
  }

  function notifyFacesChanged() {
    if (typeof broadcast === 'function') {
      try { broadcast('visual-memory:face-changed', faceStatus()); } catch {}
    }
  }

  function faceStatus() {
    const faces = readJsonArray(facesIndexPath).map(({ embedding, ...rest }) => ({
      ...rest,
      hasEmbedding: Array.isArray(embedding) && embedding.length > 0,
    }));
    return {
      ok: true,
      hasFace: faces.length > 0,
      face: faces[0] || null,
      enrolledCount: faces.length,
      faces,
    };
  }

  function faceEnroll({ name = '', embedding = [], templates, photo = '', image = '', mimeType = 'image/png' } = {}) {
    const cleanName = String(name || '').trim() || 'Owner';
    let vec = Array.isArray(embedding) && embedding.length >= 4 ? embedding.map(Number) : null;
    if (!vec && Array.isArray(templates) && templates.length > 0) {
      const first = Array.isArray(templates[0]) ? templates[0] : (Array.isArray(templates[0]?.embedding) ? templates[0].embedding : null);
      if (first && first.length >= 4) {
        const dims = first.length;
        const avg = new Array(dims).fill(0);
        let count = 0;
        for (const t of templates) {
          const arr = Array.isArray(t) ? t : t?.embedding;
          if (Array.isArray(arr) && arr.length === dims) {
            for (let i = 0; i < dims; i += 1) avg[i] += Number(arr[i]) || 0;
            count += 1;
          }
        }
        if (count > 0) vec = avg.map((v) => v / count);
      }
    }
    if (!vec) return { ok: false, error: 'invalid_embedding' };
    ensureDirs();
    const id = crypto.randomUUID();
    const rawImg = photo || image;
    let photoFile = '';
    if (rawImg) {
      const ext = /jpe?g/i.test(mimeType) ? 'jpg' : 'png';
      photoFile = `${id}.${ext}`;
      const raw = String(rawImg).replace(/^data:[^;]+;base64,/, '');
      fs.writeFileSync(path.join(facesDir, photoFile), Buffer.from(raw, 'base64'));
    }
    const faces = readJsonArray(facesIndexPath);
    const record = {
      id,
      name: cleanName,
      embedding: vec,
      photoFile,
      createdAt: new Date().toISOString(),
    };
    faces.push(record);
    writeJsonArray(facesIndexPath, faces);
    notifyFacesChanged();
    const st = faceStatus();
    return {
      ...st,
      ok: true,
      album: true,
      face: { id: record.id, name: record.name, photoFile: record.photoFile, createdAt: record.createdAt },
    };
  }

  function identify({ embedding = [], threshold = 0.78 } = {}) {
    if (!Array.isArray(embedding) || embedding.length < 4) {
      return { ok: false, matched: false, error: 'invalid_embedding' };
    }
    const faces = readJsonArray(facesIndexPath);
    let best = null;
    let bestScore = -1;
    for (const face of faces) {
      const score = cosineSimilarity(embedding, face.embedding);
      if (score > bestScore) {
        bestScore = score;
        best = face;
      }
    }
    const matched = Boolean(best && bestScore >= threshold);
    return {
      ok: true,
      matched,
      score: Number(Math.max(0, bestScore).toFixed(4)),
      face: matched ? { id: best.id, name: best.name } : null,
    };
  }

  function faceRename({ id = '', name = '' } = {}) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return { ok: false, error: 'missing_name' };
    const faces = readJsonArray(facesIndexPath);
    const idx = faces.findIndex((f) => f.id === id);
    if (idx < 0) return { ok: false, error: 'not_found' };
    faces[idx] = { ...faces[idx], name: cleanName, updatedAt: new Date().toISOString() };
    writeJsonArray(facesIndexPath, faces);
    notifyFacesChanged();
    return { ok: true, face: { id: faces[idx].id, name: cleanName } };
  }

  function faceForget({ id = '' } = {}) {
    const faces = readJsonArray(facesIndexPath);
    const target = faces.find((f) => f.id === id);
    if (target?.photoFile) {
      try { fs.unlinkSync(path.join(facesDir, target.photoFile)); } catch {}
    }
    writeJsonArray(facesIndexPath, faces.filter((f) => f.id !== id));
    notifyFacesChanged();
    return { ok: true };
  }

  function facePhoto({ id = '' } = {}) {
    const faces = readJsonArray(facesIndexPath);
    const target = faces.find((f) => f.id === id);
    if (!target || !target.photoFile) return { ok: false, error: 'not_found' };
    const p = path.join(facesDir, target.photoFile);
    if (!fs.existsSync(p)) return { ok: false, error: 'file_missing' };
    return { ok: true, dataUrl: `data:image/png;base64,${fs.readFileSync(p).toString('base64')}` };
  }

  return {
    status,
    listPhotos,
    thumbnail,
    savePhoto,
    updatePhoto,
    forgetPhoto,
    openPhoto,
    faceStatus,
    faceEnroll,
    identify,
    faceRename,
    faceForget,
    facePhoto,
  };
}

module.exports = { createVisualMemoryService, cosineSimilarity };
