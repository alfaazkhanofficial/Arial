'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeAtomic } = require('../file-memory/store');

const VERSION = 1;
const DIM = 256;
const OWNER = 'owner';
const MAX_PEOPLE = 12;
const MAX_TEMPLATES = 3;
const MAX_NAME = 40;
const VALID_UNKNOWN = ['talk', 'ignore'];
const VALID_ACCOUNT = /^[A-Za-z0-9_-]{1,80}$/;

function voicesRootFor(appDataDir) {
  return path.join(appDataDir, 'Stonic AI', 'Voices');
}

function cleanName(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .trim();
}

function cleanId(raw) {
  return String(raw || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
}

function cleanVector(raw) {
  if (!Array.isArray(raw) || raw.length !== DIM) return null;
  let sum = 0;
  for (const v of raw) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    sum += v * v;
  }
  const norm = Math.sqrt(sum);
  if (!(norm > 0.1)) return null;
  return raw.map((v) => Math.round((v / norm) * 1_000_000) / 1_000_000);
}

function cleanPerson(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const templates = Array.isArray(raw.templates)
    ? raw.templates.map(cleanVector).filter(Boolean).slice(0, MAX_TEMPLATES)
    : [];
  if (templates.length === 0) return null;
  const id = cleanId(raw.id);
  const name = cleanName(raw.name);
  if (!id || (!name && id !== OWNER)) return null;
  const isOwner = id === OWNER;
  return {
    id,
    name: name || (isOwner ? 'You' : ''),
    relation: isOwner ? '' : cleanName(raw.relation),
    canWork: isOwner ? true : raw.canWork === true,
    canKnow: isOwner ? true : raw.canKnow === true,
    templates,
    createdAt: Number(raw.createdAt) || 0,
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

const EMPTY = Object.freeze({
  on: false,
  unknown: 'talk',
  seen: false,
  people: [],
});

class VoiceStore {
  constructor({ rootDir, ownerProvider, now = () => Date.now(), log = () => {} }) {
    this.rootDir = rootDir;
    this.ownerProvider = ownerProvider;
    this.now = now;
    this.log = log;
    this._cache = null;
  }

  filePath() {
    let key = '';
    try {
      key = String(this.ownerProvider() || '');
    } catch {
      key = '';
    }
    if (VALID_ACCOUNT.test(key)) {
      return path.join(this.rootDir, `${key}.json`);
    }
    return '';
  }

  _read() {
    const file = this.filePath();
    if (!file) return EMPTY;
    let stat = null;
    try {
      stat = fs.statSync(file);
    } catch {
      stat = null;
    }
    if (!stat) {
      this._cache = null;
      return EMPTY;
    }
    if (
      this._cache
      && this._cache.file === file
      && this._cache.mtimeMs === stat.mtimeMs
      && this._cache.size === stat.size
    ) {
      return this._cache.data;
    }
    let data = EMPTY;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const seen = new Set();
      const people = (Array.isArray(parsed?.people) ? parsed.people : [])
        .map(cleanPerson)
        .filter((p) => {
          if (!p || seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        })
        .slice(0, MAX_PEOPLE);
      data = {
        on: parsed?.on === true,
        unknown: parsed?.unknown === 'ignore' ? 'ignore' : 'talk',
        seen: parsed?.seen === true,
        people,
      };
    } catch {
      this.log('warn', '[Voices] file parhi na ja saki — koi awaaz nahi');
    }
    this._cache = { file, mtimeMs: stat.mtimeMs, size: stat.size, data };
    return data;
  }

  _write(patch) {
    const file = this.filePath();
    if (!file) return { ok: false, reason: 'signed_out' };
    const next = { ...this._read(), ...patch };
    const { on, unknown, seen, people } = next;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const payload = JSON.stringify({
        version: VERSION,
        about: 'Stonic voice recognition on this PC: numbers made from voices, not recordings. Never uploaded. Settings > Voice Recognition deletes them.',
        on,
        unknown,
        seen,
        people,
      }, null, 2) + '\n';
      writeAtomic(file, payload);
      this._cache = null;
      return { ok: true };
    } catch (err) {
      this.log('error', `[Voices] save nakaam: ${err?.code || 'error'}`);
      return { ok: false, reason: 'save_failed' };
    }
  }

  status() {
    if (!this.filePath()) {
      return { ok: false, reason: 'signed_out', on: false, unknown: 'talk', seen: false, owner: null, people: [], room: MAX_PEOPLE };
    }
    const data = this._read();
    const list = data.people.map((p) => ({
      id: p.id,
      name: p.name,
      relation: p.relation,
      canWork: p.canWork,
      canKnow: p.canKnow,
      templates: p.templates.length,
    }));
    const owner = list.find((p) => p.id === OWNER) || null;
    return {
      ok: true,
      on: data.on && Boolean(owner),
      unknown: data.unknown,
      seen: data.seen,
      owner,
      people: list.filter((p) => p.id !== OWNER),
      room: Math.max(0, MAX_PEOPLE - list.length - (owner ? 0 : 1)),
    };
  }

  forEngine(ownerName = '') {
    const data = this._read();
    if (!data.on || !data.people.some((p) => p.id === OWNER)) return null;
    const overrideOwner = cleanName(ownerName);
    return {
      on: true,
      unknown: data.unknown,
      people: data.people.map((p) => ({
        id: p.id,
        name: p.id === OWNER ? (overrideOwner || p.name) : p.name,
        relation: p.relation,
        can_work: p.canWork,
        can_know: p.canKnow,
        templates: p.templates,
      })),
    };
  }

  set({ on, unknown, seen } = {}) {
    const patch = {};
    if (typeof on === 'boolean') {
      if (on && !this._read().people.some((p) => p.id === OWNER)) {
        return { ok: false, reason: 'no_owner' };
      }
      patch.on = on;
    }
    if (VALID_UNKNOWN.includes(unknown)) {
      patch.unknown = unknown;
    }
    if (seen === true) {
      patch.seen = true;
    }
    if (Object.keys(patch).length === 0) return { ok: false, reason: 'bad_input' };
    return this._write(patch);
  }

  save({ id, name, relation, canWork, canKnow, templates } = {}) {
    if (!this.filePath()) return { ok: false, reason: 'signed_out' };
    const data = this._read();
    const resolvedId = cleanId(id) || `v${crypto.randomBytes(5).toString('hex')}`;
    const existing = data.people.find((p) => p.id === resolvedId);
    const ts = this.now();
    const person = cleanPerson({
      id: resolvedId,
      name: cleanName(name) || existing?.name || (resolvedId === OWNER ? 'You' : ''),
      relation: relation !== undefined ? relation : existing?.relation,
      canWork: typeof canWork === 'boolean' ? canWork : existing?.canWork,
      canKnow: typeof canKnow === 'boolean' ? canKnow : existing?.canKnow,
      templates,
      createdAt: existing?.createdAt || ts,
      updatedAt: ts,
    });
    if (!person) return { ok: false, reason: 'bad_input' };
    const isOwner = person.id === OWNER;
    const otherCount = data.people.filter((p) => p.id !== person.id).length;
    if (otherCount >= MAX_PEOPLE - (isOwner ? 0 : 1)) {
      return { ok: false, reason: 'full' };
    }
    let people;
    if (existing) {
      people = data.people.map((p) => (p.id === person.id ? person : p));
    } else if (isOwner) {
      people = [person, ...data.people];
    } else {
      people = [...data.people, person];
    }
    const patch = { people };
    if (isOwner && !existing) {
      patch.on = true;
      patch.seen = true;
    }
    const res = this._write(patch);
    return res.ok ? { ok: true, id: person.id } : res;
  }

  change(id, { name, relation, canWork, canKnow } = {}) {
    const data = this._read();
    const person = data.people.find((p) => p.id === id);
    if (!person) return { ok: false, reason: 'not_found' };
    return this.save({
      id: person.id,
      name,
      relation,
      canWork,
      canKnow,
      templates: person.templates,
    });
  }

  forget(id) {
    const data = this._read();
    if (!data.people.some((p) => p.id === id)) return { ok: false, reason: 'not_found' };
    const people = data.people.filter((p) => p.id !== id);
    return this._write({
      people,
      ...(id === OWNER ? { on: false } : null),
    });
  }

  nameOf(id) {
    return this._read().people.find((p) => p.id === id)?.name || '';
  }
}

module.exports = { VoiceStore, voicesRootFor, OWNER, MAX_PEOPLE, DIM };
