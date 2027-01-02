'use strict';

// ═══════════════════════════════════════════════════════════════
//  VisualMemoryService — Unified photo & face memory orchestrator
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { PhotoMemory } = require('./photos');
const { FaceStore, cosineSimilarity } = require('./faces');
const { encodeMemoryPhoto, thumbnailDataUrl, MEMORY_MAX_SIDE, THUMB_SIDE } = require('./photo-codec');

function bytesFrom(input) {
  if (Buffer.isBuffer(input)) return input;
  if (ArrayBuffer.isView(input)) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (typeof input !== 'string' || !input) return null;
  if (input.startsWith('data:')) {
    const comma = input.indexOf(',');
    if (comma === -1) return null;
    const b64 = input.slice(comma + 1).trim();
    return b64 ? Buffer.from(b64, 'base64') : null;
  }
  const compact = input.replace(/\s+/g, '');
  if (/^[A-Za-z0-9+/=]+$/.test(compact) && compact.length >= 16) {
    return Buffer.from(compact, 'base64');
  }
  if (fs.existsSync(input)) {
    try { return fs.readFileSync(input); } catch { return null; }
  }
  return null;
}

function formatPhotoPublic(item) {
  const itemPath = item.path || item.imagePath || item.id;
  return {
    id: item.id,
    rel: item.rel || '',
    path: itemPath,
    virtualPath: item.virtualPath || '',
    imagePath: item.imagePath || '',
    fileName: item.fileName || '',
    title: item.title || item.description || 'Visual Memory',
    description: item.description || item.title || '',
    body: item.body !== undefined ? item.body : (item.story || ''),
    story: item.story !== undefined ? item.story : (item.body || ''),
    people: Array.isArray(item.people) ? item.people : [],
    feeling: item.feeling || '',
    tags: Array.isArray(item.tags) ? item.tags : [],
    source: item.source || 'panel',
    loose: Boolean(item.loose),
    date: item.date || '',
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

class VisualMemoryService {
  constructor({
    userDataDir,
    memoriesDir,
    fileMemory = null,
    openExternalPath = null,
    broadcast = null,
    nativeImage = null,
  } = {}) {
    if (!userDataDir && !memoriesDir && !fileMemory?.dir) {
      throw new Error('VisualMemoryService: userDataDir or memoriesDir is required');
    }
    this.userDataDir = userDataDir ? path.resolve(userDataDir) : path.dirname(path.resolve(memoriesDir || fileMemory.dir));
    this.memoriesDir = path.resolve(memoriesDir || fileMemory?.dir || path.join(this.userDataDir, 'memories'));
    this.facesDir = path.join(this.userDataDir, 'visual_memories', 'faces');
    this.openExternalPath = openExternalPath;
    this.broadcast = broadcast;
    this.nativeImage = nativeImage;

    this.photos = new PhotoMemory({
      memoriesDir: this.memoriesDir,
      fileMemory,
    });
    this.faces = new FaceStore({
      rootDir: this.facesDir,
    });
  }

  _notifyFacesChanged() {
    if (typeof this.broadcast === 'function') {
      try { this.broadcast('visual-memory:face-changed', this.faceStatus()); } catch {}
    }
  }

  status() {
    const photos = this.photos.list();
    const fst = this.faces.status();
    return {
      ok: true,
      dir: this.photos.rootDir,
      photos: photos.length,
      photoCount: photos.length,
      faceCount: fst.enrolledCount,
      face: fst.face ? { known: true, name: fst.face.name, since: fst.face.createdAt } : { known: false },
    };
  }

  listPhotos({ query = '', tag = '', person = '' } = {}) {
    const items = this.photos.list({ query, tag, person });
    return { ok: true, photos: items.map(formatPhotoPublic) };
  }

  thumbnail({ path: p = '', id = '', side = THUMB_SIDE } = {}) {
    const target = this.photos.find({ id, path: p });
    if (!target || !target.imagePath || !fs.existsSync(target.imagePath)) {
      return { ok: false, error: 'not_found' };
    }
    const raw = fs.readFileSync(target.imagePath);
    const thumb = thumbnailDataUrl(raw, {
      nativeImage: this.nativeImage,
      side: Number(side) > 0 ? Number(side) : THUMB_SIDE,
      mimeType: target.mimeType,
    });
    if (!thumb.ok) return { ok: false, error: thumb.reason || 'encode_failed' };
    return {
      ok: true,
      id: target.id,
      path: target.path,
      dataUrl: thumb.dataUrl,
      width: thumb.width,
      height: thumb.height,
    };
  }

  savePhoto({
    image = '',
    title = '',
    description,
    body,
    story = '',
    people = [],
    feeling = '',
    tags = [],
    mimeType = '',
    source = 'panel',
    loose = false,
  } = {}) {
    const rawBuf = bytesFrom(image);
    let buffer = rawBuf;
    let finalMime = mimeType || 'image/png';
    if (rawBuf && rawBuf.length > 0) {
      const encoded = encodeMemoryPhoto(rawBuf, {
        nativeImage: this.nativeImage,
        maxSide: MEMORY_MAX_SIDE,
      });
      if (!encoded.ok) {
        return { ok: false, error: encoded.reason || 'invalid_image' };
      }
      buffer = encoded.buffer;
      finalMime = encoded.mimeType || finalMime;
    }

    const saved = this.photos.save({
      buffer,
      mimeType: finalMime,
      title,
      description,
      body,
      story,
      people,
      feeling,
      tags,
      source,
      loose,
    });
    const pub = formatPhotoPublic(saved);
    return { ok: true, id: pub.id, path: pub.path, photo: pub };
  }

  updatePhoto({ path: p = '', id = '', title, description, body, story, people, feeling, tags } = {}) {
    const updated = this.photos.update({ id, path: p, title, description, body, story, people, feeling, tags });
    if (!updated) return { ok: false, error: 'not_found' };
    const pub = formatPhotoPublic(updated);
    return { ok: true, id: pub.id, path: pub.path, photo: pub };
  }

  forgetPhoto({ path: p = '', id = '' } = {}) {
    const removed = this.photos.forget({ id, path: p });
    return removed ? { ok: true } : { ok: false, error: 'not_found' };
  }

  async openPhoto({ path: p = '', id = '' } = {}) {
    const target = this.photos.find({ id, path: p });
    if (!target) {
      if (p && fs.existsSync(String(p)) && typeof this.openExternalPath === 'function') {
        await this.openExternalPath(String(p));
        return { ok: true, path: String(p) };
      }
      return { ok: false, error: 'not_found' };
    }
    let dataUrl = '';
    if (target.imagePath && fs.existsSync(target.imagePath)) {
      const raw = fs.readFileSync(target.imagePath);
      const thumb = thumbnailDataUrl(raw, {
        nativeImage: this.nativeImage,
        side: MEMORY_MAX_SIDE,
        mimeType: target.mimeType,
      });
      if (thumb.ok) dataUrl = thumb.dataUrl;
    }
    const pub = formatPhotoPublic(target);
    return {
      ok: true,
      id: pub.id,
      path: pub.path,
      dataUrl,
      title: pub.title,
      description: pub.description,
      body: pub.body,
    };
  }

  faceStatus() {
    return this.faces.status();
  }

  faceEnroll({ name = '', relation = '', embedding = [], templates, photo = '', image = '', mimeType = '', memory } = {}) {
    const rawImg = photo || image;
    const rawBuf = bytesFrom(rawImg);
    let photoBuffer = null;
    let ext = 'png';
    if (rawBuf && rawBuf.length > 0) {
      const encoded = encodeMemoryPhoto(rawBuf, {
        nativeImage: this.nativeImage,
        maxSide: 960,
      });
      if (encoded.ok) {
        photoBuffer = encoded.buffer;
        ext = /jpeg|jpg/i.test(encoded.mimeType) ? 'jpg' : 'png';
      } else {
        photoBuffer = rawBuf;
        ext = /jpe?g/i.test(mimeType) ? 'jpg' : 'png';
      }
    }

    const res = this.faces.enroll({
      name,
      relation,
      embedding,
      templates,
      photoBuffer,
      ext,
    });
    if (!res.ok) return res;

    let albumSaved = false;
    if (memory !== false && rawBuf && rawBuf.length > 0) {
      try {
        const cleanName = String(name || '').trim() || 'My face';
        const memTitle = cleanName === 'My face' ? 'My face' : `${cleanName}'s face`;
        const pRes = this.savePhoto({
          image: rawImg,
          title: memTitle,
          description: memTitle,
          body: 'Their own face, taken with the webcam so ARIAL knows how they look.',
          people: cleanName !== 'My face' ? [cleanName] : [],
          tags: ['face', 'camera'],
          source: 'camera',
          mimeType,
        });
        albumSaved = Boolean(pRes?.ok);
      } catch {}
    }

    this._notifyFacesChanged();
    const st = this.faces.status();
    return {
      ...st,
      ok: true,
      face: res.face,
      album: albumSaved,
    };
  }

  enrollFace(args) {
    return this.faceEnroll(args);
  }

  identify(args = {}) {
    return this.faces.identify(args);
  }

  faceRename(args = {}) {
    const res = this.faces.rename(args);
    if (res.ok) this._notifyFacesChanged();
    return res;
  }

  renameFace(args) {
    return this.faceRename(args);
  }

  faceForget(args = {}) {
    const res = this.faces.forget(args);
    if (res.ok) this._notifyFacesChanged();
    return res;
  }

  forgetFace(args) {
    return this.faceForget(args);
  }

  facePhoto({ id = '', side = THUMB_SIDE } = {}) {
    const hit = this.faces.getPhotoRecord({ id });
    if (!hit) return { ok: false, error: 'not_found' };
    const raw = fs.readFileSync(hit.fullPath);
    const thumb = thumbnailDataUrl(raw, {
      nativeImage: this.nativeImage,
      side: Number(side) > 0 ? Number(side) : THUMB_SIDE,
    });
    if (!thumb.ok) return { ok: false, error: 'encode_failed' };
    return { ok: true, dataUrl: thumb.dataUrl };
  }
}

function createVisualMemoryService(opts = {}) {
  return new VisualMemoryService(opts);
}

module.exports = {
  VisualMemoryService,
  createVisualMemoryService,
  bytesFrom,
  cosineSimilarity,
};
