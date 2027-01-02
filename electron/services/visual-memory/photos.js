'use strict';

// ═══════════════════════════════════════════════════════════════
//  PhotoMemory — Paired .md + .jpg photo memories in photo-memory/
// ═══════════════════════════════════════════════════════════════

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { parseNote, noteImageName, writeAtomic, VIRTUAL_ROOT, PHOTO_FOLDER } = require('../file-memory/store');

const VALID_PHOTO_REL_RE = /^photo-memory\/[a-z0-9][a-z0-9._-]{0,120}\.(md|jpe?g|png|webp)$/i;
const VALID_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp)$/i;
const VALID_SOURCES = new Set(['camera', 'attachment', 'clipboard', 'panel', 'tool']);

function slugifyTitle(title) {
  const clean = String(title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return clean || 'photo';
}

function dateFromName(name) {
  const m = /^(\d{4}-\d{2}-\d{2})-/.exec(path.basename(String(name || '')));
  return m ? m[1] : '';
}

function formatDatePrefix(ts = Date.now()) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function yamlStr(val) {
  return JSON.stringify(String(val ?? ''));
}

function parseListField(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  const s = String(raw || '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const arr = JSON.parse(s);
      if (Array.isArray(arr)) return arr.map((x) => String(x).trim()).filter(Boolean);
    } catch {}
  }
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

function serializePhotoNote({
  id,
  name,
  description,
  imageName,
  body,
  people = [],
  tags = [],
  feeling = '',
  source = 'panel',
  loose = false,
  createdAt,
  updatedAt,
  mimeType = 'image/jpeg',
}) {
  const lines = [
    '---',
    `name: ${yamlStr(name)}`,
    `description: ${yamlStr(description)}`,
    'metadata:',
    '  type: photo',
    `  id: ${yamlStr(id)}`,
    `  image: ${yamlStr(imageName)}`,
    `  mime: ${yamlStr(mimeType)}`,
    `  people: ${JSON.stringify(people)}`,
    `  tags: ${JSON.stringify(tags)}`,
    `  feeling: ${yamlStr(feeling)}`,
    `  source: ${yamlStr(source)}`,
    `  loose: ${loose ? 'true' : 'false'}`,
    `  created_at: ${yamlStr(createdAt)}`,
    `  updated_at: ${yamlStr(updatedAt)}`,
    '---',
    '',
    String(body || '').trim(),
    '',
  ];
  return lines.join('\n');
}

class PhotoMemory {
  constructor({ rootDir, memoriesDir, fileMemory = null, now = () => Date.now(), log = () => {} } = {}) {
    if (!rootDir && !memoriesDir && !fileMemory?.dir) {
      throw new Error('PhotoMemory: rootDir or memoriesDir or fileMemory is required');
    }
    this.memoriesDir = path.resolve(memoriesDir || fileMemory?.dir || path.dirname(rootDir));
    this.rootDir = path.resolve(rootDir || path.join(this.memoriesDir, PHOTO_FOLDER));
    this.fileMemory = fileMemory;
    this.now = now;
    this.log = log;
  }

  ensure() {
    fs.mkdirSync(this.rootDir, { recursive: true });
    return this;
  }

  _noteRel(baseName) {
    return `${PHOTO_FOLDER}/${baseName}.md`;
  }

  _imageRel(imageName) {
    return `${PHOTO_FOLDER}/${imageName}`;
  }

  _abs(relOrName) {
    const clean = String(relOrName || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (clean.startsWith(`${VIRTUAL_ROOT.slice(1)}/`)) {
      return path.join(this.memoriesDir, ...clean.slice(VIRTUAL_ROOT.length).split('/').filter(Boolean));
    }
    if (clean.startsWith(`${PHOTO_FOLDER}/`)) {
      return path.join(this.memoriesDir, ...clean.split('/').filter(Boolean));
    }
    return path.join(this.rootDir, path.basename(clean));
  }

  _allocateStem(title) {
    this.ensure();
    const datePrefix = formatDatePrefix(this.now());
    const slug = slugifyTitle(title);
    for (let i = 1; i <= 1000; i += 1) {
      const candidate = i === 1 ? `${datePrefix}-${slug}` : `${datePrefix}-${slug}-${i}`;
      const mdPath = path.join(this.rootDir, `${candidate}.md`);
      const jpgPath = path.join(this.rootDir, `${candidate}.jpg`);
      const pngPath = path.join(this.rootDir, `${candidate}.png`);
      const webpPath = path.join(this.rootDir, `${candidate}.webp`);
      if (!fs.existsSync(mdPath) && !fs.existsSync(jpgPath) && !fs.existsSync(pngPath) && !fs.existsSync(webpPath)) {
        return candidate;
      }
    }
    throw new Error('Too many photos with that name today. Give it a different title.');
  }

  _readNoteFile(mdFileName) {
    const mdAbs = path.join(this.rootDir, mdFileName);
    let raw = '';
    try {
      raw = fs.readFileSync(mdAbs, 'utf8');
    } catch {
      return null;
    }
    let stat = null;
    try { stat = fs.statSync(mdAbs); } catch {}
    const parsed = parseNote(raw);
    const meta = parsed.metadata || {};
    const stem = mdFileName.replace(/\.md$/i, '');

    let imageName = noteImageName(parsed);
    if (!imageName) {
      for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) {
        if (fs.existsSync(path.join(this.rootDir, `${stem}${ext}`))) {
          imageName = `${stem}${ext}`;
          break;
        }
      }
    }

    const imageAbs = imageName ? path.join(this.rootDir, imageName) : '';
    const rel = this._noteRel(stem);
    const id = String(meta.id || rel);
    const desc = parsed.description || parsed.name || 'Visual Memory';
    const body = String(parsed.body || '').trim();
    const createdAt = meta.created_at || (stat ? new Date(stat.birthtimeMs || stat.mtimeMs).toISOString() : new Date().toISOString());
    const updatedAt = meta.updated_at || (stat ? new Date(stat.mtimeMs).toISOString() : createdAt);

    return {
      id,
      rel,
      virtualPath: `${VIRTUAL_ROOT}/${rel}`,
      mdPath: mdAbs,
      path: mdAbs,
      imageName,
      imagePath: imageAbs && fs.existsSync(imageAbs) ? imageAbs : '',
      fileName: imageName,
      mimeType: meta.mime || (/\.png$/i.test(imageName) ? 'image/png' : /\.webp$/i.test(imageName) ? 'image/webp' : 'image/jpeg'),
      title: desc,
      description: desc,
      body,
      story: body,
      people: parseListField(meta.people),
      tags: parseListField(meta.tags),
      feeling: String(meta.feeling || ''),
      source: String(meta.source || 'panel'),
      loose: meta.loose === 'true' || meta.loose === true,
      date: dateFromName(mdFileName),
      createdAt,
      updatedAt,
      mtimeMs: stat ? stat.mtimeMs : 0,
    };
  }

  _notifyMemory(op, item) {
    if (!this.fileMemory || typeof this.fileMemory.emit !== 'function') return;
    try {
      this.fileMemory.emit('changed', { op, path: item.virtualPath || `${VIRTUAL_ROOT}/${item.rel}` });
    } catch {}
  }

  list({ query = '', tag = '', person = '' } = {}) {
    if (!fs.existsSync(this.rootDir)) return [];
    const q = String(query || '').trim().toLowerCase();
    const t = String(tag || '').trim().toLowerCase();
    const p = String(person || '').trim().toLowerCase();

    let entries = [];
    try {
      entries = fs.readdirSync(this.rootDir, { withFileTypes: true });
    } catch {
      return [];
    }

    const mdNames = new Set(entries.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name));
    const items = [];
    for (const mdName of mdNames) {
      const item = this._readNoteFile(mdName);
      if (item) items.push(item);
    }

    // Also surface any loose image file that has no .md note yet
    for (const e of entries) {
      if (!e.isFile() || !VALID_IMAGE_EXT_RE.test(e.name)) continue;
      const stem = e.name.replace(VALID_IMAGE_EXT_RE, '');
      if (mdNames.has(`${stem}.md`)) continue;
      if (items.some((x) => x.imageName === e.name)) continue;
      const imgAbs = path.join(this.rootDir, e.name);
      let stat = null;
      try { stat = fs.statSync(imgAbs); } catch {}
      const ts = stat ? new Date(stat.mtimeMs).toISOString() : new Date().toISOString();
      items.push({
        id: `${PHOTO_FOLDER}/${e.name}`,
        rel: `${PHOTO_FOLDER}/${e.name}`,
        virtualPath: `${VIRTUAL_ROOT}/${PHOTO_FOLDER}/${e.name}`,
        mdPath: '',
        path: imgAbs,
        imageName: e.name,
        imagePath: imgAbs,
        fileName: e.name,
        mimeType: /\.png$/i.test(e.name) ? 'image/png' : 'image/jpeg',
        title: stem,
        description: stem,
        body: '',
        story: '',
        people: [],
        tags: [],
        feeling: '',
        source: 'panel',
        loose: true,
        date: dateFromName(e.name),
        createdAt: ts,
        updatedAt: ts,
        mtimeMs: stat ? stat.mtimeMs : 0,
      });
    }

    items.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0) || a.rel.localeCompare(b.rel));

    return items.filter((item) => {
      if (q) {
        const hay = `${item.title} ${item.description} ${item.body} ${item.feeling} ${item.people.join(' ')} ${item.tags.join(' ')} ${item.rel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (t && !item.tags.some((x) => x.toLowerCase() === t)) return false;
      if (p && !item.people.some((x) => x.toLowerCase() === p)) return false;
      return true;
    });
  }

  find({ id = '', path: pathArg = '' } = {}) {
    const items = this.list();
    if (id) {
      const hit = items.find((i) => i.id === id);
      if (hit) return hit;
    }
    if (pathArg) {
      const raw = String(pathArg).trim();
      const norm = path.resolve(raw).toLowerCase();
      const slash = raw.replace(/\\/g, '/').toLowerCase();
      const hit = items.find((i) => (
        i.id === raw
        || i.rel.toLowerCase() === slash
        || i.virtualPath.toLowerCase() === slash
        || i.fileName.toLowerCase() === path.basename(raw).toLowerCase()
        || (i.path && path.resolve(i.path).toLowerCase() === norm)
        || (i.imagePath && path.resolve(i.imagePath).toLowerCase() === norm)
      ));
      if (hit) return hit;
    }
    return null;
  }

  save({
    buffer = null,
    mimeType = 'image/jpeg',
    title = '',
    description,
    body,
    story = '',
    people = [],
    feeling = '',
    tags = [],
    source = 'panel',
    loose = false,
  } = {}) {
    this.ensure();
    const id = crypto.randomUUID();
    const descStr = String(description !== undefined ? description : title || '').trim() || 'Visual Memory';
    const bodyStr = String(body !== undefined ? body : story || '').trim();
    const cleanPeople = Array.isArray(people) ? people.map((x) => String(x).trim()).filter(Boolean).slice(0, 20) : [];
    const cleanTags = Array.isArray(tags) ? tags.map((x) => String(x).trim()).filter(Boolean).slice(0, 20) : [];
    const cleanSource = VALID_SOURCES.has(source) ? source : 'panel';

    const stem = this._allocateStem(descStr);
    const ext = /png/i.test(mimeType) ? 'png' : /webp/i.test(mimeType) ? 'webp' : 'jpg';
    const imageName = buffer && buffer.length > 0 ? `${stem}.${ext}` : '';
    if (imageName) {
      const imgTmp = path.join(this.rootDir, `.${imageName}.tmp-${process.pid}-${Date.now().toString(36)}`);
      fs.writeFileSync(imgTmp, buffer);
      fs.renameSync(imgTmp, path.join(this.rootDir, imageName));
    }

    const nowIso = new Date(this.now()).toISOString();
    const noteText = serializePhotoNote({
      id,
      name: slugifyTitle(descStr),
      description: descStr,
      imageName,
      body: bodyStr,
      people: cleanPeople,
      tags: cleanTags,
      feeling: String(feeling || '').trim(),
      source: cleanSource,
      loose: Boolean(loose),
      createdAt: nowIso,
      updatedAt: nowIso,
      mimeType,
    });

    const mdFileName = `${stem}.md`;
    writeAtomic(path.join(this.rootDir, mdFileName), noteText);

    const saved = this._readNoteFile(mdFileName);
    if (saved && this.fileMemory && typeof this.fileMemory.addPointers === 'function') {
      try {
        this.fileMemory.addPointers([{ rel: saved.rel, description: saved.description }]);
      } catch {}
    }
    if (saved) this._notifyMemory('create', saved);
    return saved;
  }

  update({ id = '', path: pathArg = '', title, description, body, story, people, feeling, tags } = {}) {
    const existing = this.find({ id, path: pathArg });
    if (!existing) return null;

    const nextDesc = description !== undefined
      ? String(description).trim()
      : (title !== undefined ? String(title).trim() : existing.description);
    const nextBody = body !== undefined
      ? String(body).trim()
      : (story !== undefined ? String(story).trim() : existing.body);
    const nextPeople = Array.isArray(people)
      ? people.map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
      : existing.people;
    const nextTags = Array.isArray(tags)
      ? tags.map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
      : existing.tags;
    const nextFeeling = feeling !== undefined ? String(feeling).trim() : existing.feeling;

    const mdName = existing.mdPath ? path.basename(existing.mdPath) : `${path.basename(existing.imageName, path.extname(existing.imageName))}.md`;
    const nowIso = new Date(this.now()).toISOString();
    const noteText = serializePhotoNote({
      id: existing.id,
      name: slugifyTitle(nextDesc || existing.title),
      description: nextDesc || existing.title,
      imageName: existing.imageName,
      body: nextBody,
      people: nextPeople,
      tags: nextTags,
      feeling: nextFeeling,
      source: existing.source,
      loose: false,
      createdAt: existing.createdAt,
      updatedAt: nowIso,
      mimeType: existing.mimeType,
    });

    writeAtomic(path.join(this.rootDir, mdName), noteText);
    const updated = this._readNoteFile(mdName);
    if (updated) this._notifyMemory('update', updated);
    return updated;
  }

  forget({ id = '', path: pathArg = '' } = {}) {
    const existing = this.find({ id, path: pathArg });
    if (!existing) return false;
    if (existing.mdPath && fs.existsSync(existing.mdPath)) {
      try { fs.unlinkSync(existing.mdPath); } catch {}
    }
    if (existing.imagePath && fs.existsSync(existing.imagePath)) {
      try { fs.unlinkSync(existing.imagePath); } catch {}
    }
    if (existing.rel && this.fileMemory && typeof this.fileMemory.removePointers === 'function') {
      try { this.fileMemory.removePointers(existing.rel); } catch {}
    }
    this._notifyMemory('delete', existing);
    return true;
  }

  count() {
    return this.list().length;
  }
}

module.exports = {
  PhotoMemory,
  dateFromName,
  slugifyTitle,
  VALID_PHOTO_REL_RE,
};
