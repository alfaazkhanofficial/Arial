'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

let _nativeImage = null;
function getNativeImage() {
  if (!_nativeImage) {
    try { _nativeImage = require('electron').nativeImage; } catch { _nativeImage = null; }
  }
  return _nativeImage;
}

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

function encodeImageDataUrl(imgPath, mimeType, maxSide) {
  const ni = getNativeImage();
  if (ni && maxSide && Number(maxSide) > 0) {
    try {
      const img = ni.createFromPath(imgPath);
      if (!img.isEmpty()) {
        const sz = img.getSize();
        const side = Number(maxSide);
        const resized = Math.max(sz.width, sz.height) > side
          ? (sz.width >= sz.height ? img.resize({ width: side }) : img.resize({ height: side }))
          : img;
        const jpg = resized.toJPEG(86);
        return `data:image/jpeg;base64,${jpg.toString('base64')}`;
      }
    } catch {}
  }
  const b64 = fs.readFileSync(imgPath).toString('base64');
  return `data:${mimeType || 'image/png'};base64,${b64}`;
}

function resolveRawImageBuffer(image) {
  if (!image) return { buffer: null, mimeType: 'image/png' };
  if (Buffer.isBuffer(image)) return { buffer: image, mimeType: 'image/png' };
  if (typeof image === 'object') {
    if (typeof image.path === 'string' && image.path && fs.existsSync(image.path)) {
      const ext = path.extname(image.path).toLowerCase();
      const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
      return { buffer: fs.readFileSync(image.path), mimeType };
    }
    const str = typeof image.data === 'string' ? image.data : (typeof image.dataUrl === 'string' ? image.dataUrl : '');
    if (str) return resolveRawImageBuffer(str);
    return { buffer: null, mimeType: 'image/png' };
  }
  const str = String(image);
  const m = /^data:([^;]+);base64,(.+)$/s.exec(str);
  if (m) {
    return { buffer: Buffer.from(m[2], 'base64'), mimeType: m[1] || 'image/png' };
  }
  const raw = str.replace(/^data:[^;]+;base64,/, '');
  return { buffer: Buffer.from(raw, 'base64'), mimeType: 'image/png' };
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

  function findPhoto(items, { path: p = '', id = '' } = {}) {
    if (p) {
      const normP = path.resolve(String(p)).toLowerCase();
      const hit = items.find((i) => i.id === p || i.fileName === p || (i.imagePath && path.resolve(i.imagePath).toLowerCase() === normP));
      if (hit) return hit;
    }
    if (id) return items.find((i) => i.id === id) || null;
    return null;
  }

  function formatPhotoItem(item) {
    const itemPath = item.imagePath || (item.fileName ? path.join(baseDir, item.fileName) : item.id);
    const desc = item.description !== undefined ? item.description : (item.title || '');
    const body = item.body !== undefined ? item.body : (item.story || '');
    return {
      id: item.id,
      path: itemPath,
      imagePath: itemPath,
      fileName: item.fileName || '',
      title: item.title || desc || 'Visual Memory',
      description: desc,
      body,
      story: body,
      people: item.people || [],
      feeling: item.feeling || '',
      tags: item.tags || [],
      loose: Boolean(item.loose),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  function status() {
    const photos = readJsonArray(photosIndexPath);
    const faces = readJsonArray(facesIndexPath);
    const owner = faces[0] || null;
    return {
      ok: true,
      dir: baseDir,
      photos: photos.length,
      photoCount: photos.length,
      faceCount: faces.length,
      face: owner
        ? { known: true, name: owner.name, since: owner.createdAt }
        : { known: false },
    };
  }

  function listPhotos({ query = '', tag = '', person = '' } = {}) {
    const q = String(query || '').trim().toLowerCase();
    const t = String(tag || '').trim().toLowerCase();
    const p = String(person || '').trim().toLowerCase();
    const items = readJsonArray(photosIndexPath).filter((item) => {
      const hay = `${item.title || ''} ${item.description || ''} ${item.body || ''} ${item.story || ''} ${item.feeling || ''} ${(item.people || []).join(' ')} ${(item.tags || []).join(' ')}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (t && !(item.tags || []).some((x) => String(x).toLowerCase() === t)) return false;
      if (p && !(item.people || []).some((x) => String(x).toLowerCase() === p)) return false;
      return true;
    });
    return { ok: true, photos: items.map(formatPhotoItem) };
  }

  function thumbnail({ path: p = '', id = '', side = 0 } = {}) {
    const items = readJsonArray(photosIndexPath);
    const item = findPhoto(items, { path: p, id });
    if (!item || !item.fileName) return { ok: false, error: 'not_found' };
    const imgPath = path.join(baseDir, item.fileName);
    if (!fs.existsSync(imgPath)) return { ok: false, error: 'file_missing' };
    return {
      ok: true,
      id: item.id,
      path: item.imagePath || imgPath,
      dataUrl: encodeImageDataUrl(imgPath, item.mimeType, side),
    };
  }

  function savePhoto({ image = '', title = '', description, body, story = '', people = [], feeling = '', tags = [], mimeType = '', loose = false } = {}) {
    ensureDirs();
    const id = crypto.randomUUID();
    const resolved = resolveRawImageBuffer(image);
    const finalMime = mimeType || resolved.mimeType || 'image/png';
    const ext = /jpe?g/i.test(finalMime) ? 'jpg' : /webp/i.test(finalMime) ? 'webp' : 'png';
    const fileName = `${id}.${ext}`;
    const fullPath = path.join(baseDir, fileName);
    if (resolved.buffer && resolved.buffer.length > 0) {
      fs.writeFileSync(fullPath, resolved.buffer);
    }
    const now = new Date().toISOString();
    const descStr = String(description !== undefined ? description : title || '').trim();
    const bodyStr = String(body !== undefined ? body : story || '').trim();
    const entry = {
      id,
      fileName: resolved.buffer ? fileName : '',
      imagePath: resolved.buffer ? fullPath : '',
      title: descStr || 'Visual Memory',
      description: descStr,
      body: bodyStr,
      story: bodyStr,
      people: Array.isArray(people) ? people.map((x) => String(x).trim()).filter(Boolean) : [],
      feeling: String(feeling || '').trim(),
      tags: Array.isArray(tags) ? tags.map((x) => String(x).trim()).filter(Boolean) : [],
      loose: Boolean(loose),
      mimeType: finalMime,
      createdAt: now,
      updatedAt: now,
    };
    const items = readJsonArray(photosIndexPath);
    items.unshift(entry);
    writeJsonArray(photosIndexPath, items);
    const formatted = formatPhotoItem(entry);
    return { ok: true, path: formatted.path, photo: formatted };
  }

  function updatePhoto({ path: p = '', id = '', title, description, body, story, people, feeling, tags } = {}) {
    const items = readJsonArray(photosIndexPath);
    const target = findPhoto(items, { path: p, id });
    if (!target) return { ok: false, error: 'not_found' };
    const idx = items.findIndex((i) => i.id === target.id);
    const cur = items[idx];
    const nextDesc = description !== undefined ? String(description).trim() : (title !== undefined ? String(title).trim() : (cur.description ?? cur.title ?? ''));
    const nextBody = body !== undefined ? String(body).trim() : (story !== undefined ? String(story).trim() : (cur.body ?? cur.story ?? ''));
    const next = {
      ...cur,
      title: nextDesc || cur.title || 'Visual Memory',
      description: nextDesc,
      body: nextBody,
      story: nextBody,
      loose: false,
      people: Array.isArray(people) ? people.map((x) => String(x).trim()).filter(Boolean) : cur.people || [],
      feeling: feeling !== undefined ? String(feeling).trim() : cur.feeling || '',
      tags: Array.isArray(tags) ? tags.map((x) => String(x).trim()).filter(Boolean) : cur.tags || [],
      updatedAt: new Date().toISOString(),
    };
    items[idx] = next;
    writeJsonArray(photosIndexPath, items);
    const formatted = formatPhotoItem(next);
    return { ok: true, path: formatted.path, photo: formatted };
  }

  function forgetPhoto({ path: p = '', id = '' } = {}) {
    const items = readJsonArray(photosIndexPath);
    const target = findPhoto(items, { path: p, id });
    if (!target) return { ok: false, error: 'not_found' };
    if (target.fileName) {
      try { fs.unlinkSync(path.join(baseDir, target.fileName)); } catch {}
    }
    writeJsonArray(photosIndexPath, items.filter((i) => i.id !== target.id));
    return { ok: true };
  }

  async function openPhoto({ path: p = '', id = '' } = {}) {
    const items = readJsonArray(photosIndexPath);
    const target = findPhoto(items, { path: p, id });
    if (!target) {
      if (p && fs.existsSync(String(p)) && typeof openExternalPath === 'function') {
        await openExternalPath(String(p));
        return { ok: true, path: String(p) };
      }
      return { ok: false, error: 'not_found' };
    }
    const imgPath = target.imagePath || (target.fileName ? path.join(baseDir, target.fileName) : '');
    const dataUrl = imgPath && fs.existsSync(imgPath) ? encodeImageDataUrl(imgPath, target.mimeType, 0) : '';
    const formatted = formatPhotoItem(target);
    return {
      ok: true,
      id: formatted.id,
      path: formatted.path,
      dataUrl,
      title: formatted.title,
      description: formatted.description,
      body: formatted.body,
    };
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
    const owner = faces[0] || null;
    const self = owner
      ? {
          id: owner.id,
          name: owner.name,
          since: owner.createdAt,
          photo: Boolean(owner.photoFile),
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

  function faceEnroll({ name = '', embedding = [], templates, photo = '', image = '', mimeType = 'image/png', memory } = {}) {
    const cleanName = String(name || '').trim() || 'My face';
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
    const resolved = resolveRawImageBuffer(rawImg);
    let photoFile = '';
    if (resolved.buffer && resolved.buffer.length > 0) {
      const finalMime = mimeType || resolved.mimeType || 'image/png';
      const ext = /jpe?g/i.test(finalMime) ? 'jpg' : 'png';
      photoFile = `${id}.${ext}`;
      fs.writeFileSync(path.join(facesDir, photoFile), resolved.buffer);
    }
    const existingFaces = readJsonArray(facesIndexPath);
    const sameIdx = existingFaces.findIndex((f) => String(f?.name || '').trim().toLowerCase() === cleanName.toLowerCase());
    if (sameIdx >= 0 && existingFaces[sameIdx]?.photoFile) {
      try { fs.unlinkSync(path.join(facesDir, existingFaces[sameIdx].photoFile)); } catch {}
    }
    const record = {
      id,
      name: cleanName,
      embedding: vec,
      photoFile,
      createdAt: new Date().toISOString(),
    };
    const nextFaces = sameIdx >= 0
      ? existingFaces.map((f, i) => (i === sameIdx ? record : f))
      : [record, ...existingFaces];
    writeJsonArray(facesIndexPath, nextFaces);

    let albumSaved = false;
    if (memory !== false && resolved.buffer && resolved.buffer.length > 0) {
      try {
        const memTitle = cleanName === 'My face' ? 'My face' : `${cleanName}'s face`;
        savePhoto({
          image: rawImg,
          title: memTitle,
          description: memTitle,
          body: 'Their own face, taken with the webcam so ARIAL knows how they look.',
          people: cleanName !== 'My face' ? [cleanName] : [],
          tags: ['face', 'camera'],
          mimeType: resolved.mimeType,
        });
        albumSaved = true;
      } catch {}
    }

    notifyFacesChanged();
    const st = faceStatus();
    return {
      ...st,
      ok: true,
      album: albumSaved,
    };
  }

  function identify({ frames, embedding = [], threshold = 0.78 } = {}) {
    const faces = readJsonArray(facesIndexPath);
    if (!faces.length) {
      return { ok: true, enrolled: false, known: [], unknown: 0, unclear: 0, faces: 0, matched: false, score: 0, face: null };
    }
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
        let best = null;
        let bestScore = -1;
        for (const face of faces) {
          const score = cosineSimilarity(vec, face.embedding);
          if (score > bestScore) {
            bestScore = score;
            best = face;
          }
        }
        if (best && bestScore >= threshold) knownSet.add(best.name);
        else unknown += 1;
      }
      const known = [...knownSet];
      return { ok: true, enrolled: true, known, unknown, unclear, faces: faces.length, matched: known.length > 0 };
    }
    if (!Array.isArray(embedding) || embedding.length < 4) {
      return { ok: false, enrolled: true, known: [], unknown: 0, unclear: 1, faces: faces.length, matched: false, error: 'invalid_embedding' };
    }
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
      enrolled: true,
      known: matched ? [best.name] : [],
      unknown: matched ? 0 : 1,
      unclear: 0,
      faces: faces.length,
      matched,
      score: Number(Math.max(0, bestScore).toFixed(4)),
      face: matched ? { id: best.id, name: best.name } : null,
    };
  }

  function faceRename({ id = '', name = '' } = {}) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return { ok: false, error: 'missing_name' };
    const faces = readJsonArray(facesIndexPath);
    if (!faces.length) return { ok: false, error: 'not_found' };
    const idx = id ? faces.findIndex((f) => f.id === id) : 0;
    if (idx < 0) return { ok: false, error: 'not_found' };
    faces[idx] = { ...faces[idx], name: cleanName, updatedAt: new Date().toISOString() };
    writeJsonArray(facesIndexPath, faces);
    notifyFacesChanged();
    return { ok: true, face: { id: faces[idx].id, name: cleanName } };
  }

  function faceForget({ id = '' } = {}) {
    const faces = readJsonArray(facesIndexPath);
    if (!id) {
      for (const f of faces) {
        if (f?.photoFile) {
          try { fs.unlinkSync(path.join(facesDir, f.photoFile)); } catch {}
        }
      }
      writeJsonArray(facesIndexPath, []);
      notifyFacesChanged();
      return { ok: true };
    }
    const target = faces.find((f) => f.id === id);
    if (target?.photoFile) {
      try { fs.unlinkSync(path.join(facesDir, target.photoFile)); } catch {}
    }
    const remaining = target ? faces.filter((f) => f.id !== target.id) : faces;
    writeJsonArray(facesIndexPath, remaining);
    notifyFacesChanged();
    return { ok: true };
  }

  function facePhoto({ id = '', side = 0 } = {}) {
    const faces = readJsonArray(facesIndexPath);
    const target = id ? faces.find((f) => f.id === id) : faces[0];
    if (!target || !target.photoFile) return { ok: false, error: 'not_found' };
    const p = path.join(facesDir, target.photoFile);
    if (!fs.existsSync(p)) return { ok: false, error: 'file_missing' };
    return { ok: true, dataUrl: encodeImageDataUrl(p, 'image/png', side) };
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
