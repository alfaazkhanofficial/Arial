'use strict';

const crypto = require('crypto');
const { VoiceStore, OWNER } = require('./store');
const { VoiceWorker } = require('./worker');

class VoiceIdService {
  constructor({ voicesRoot, ownerProvider, launch, emit, onChange, support, now, log, store, worker } = {}) {
    this._emit = emit;
    this._onChange = onChange || (() => undefined);
    this._support = support || (async () => true);
    this._launch = launch;
    this.store = store || new VoiceStore({
      rootDir: voicesRoot,
      ownerProvider,
      now,
      log,
    });
    this.worker = worker || new VoiceWorker({
      launch,
      onEvent: (ev) => this._heard(ev),
      log,
    });
    this._lesson = null;
    this._embedPending = new Map();
  }

  status() {
    let can = false;
    try {
      can = Boolean(this._launch && this._launch());
    } catch {
      can = false;
    }
    return {
      ...this.store.status(),
      can,
    };
  }

  async support() {
    try {
      return { ok: true, supported: await this._support() };
    } catch {
      return { ok: true, supported: null };
    }
  }

  async _changed(res, extra = {}) {
    if (!res.ok) return res;
    let live = false;
    try {
      const pushed = await this._onChange();
      live = Boolean(pushed && pushed.live === true);
    } catch {
      live = false;
    }
    const st = this.status();
    if (typeof this._emit === 'function') {
      this._emit('voice-id:changed', { status: st, live, ...extra });
    }
    return { ...res, live, status: st };
  }

  set(opts) {
    return this._changed(this.store.set(opts));
  }

  change(id, opts) {
    return this._changed(this.store.change(id, opts));
  }

  forget(id) {
    return this._changed(this.store.forget(id));
  }

  prepare() {
    return this.worker.ready();
  }

  async begin({ id, name, relation, canWork, canKnow, secs, trial } = {}) {
    const st = this.status();
    if (!st.ok) return { ok: false, reason: st.reason };
    const exists = id === OWNER || st.people.some((p) => p.id === id);
    if (id && !exists) return { ok: false, reason: 'not_found' };
    if (!id && st.room < 1) return { ok: false, reason: 'full' };
    if (!id && !String(name || '').trim()) return { ok: false, reason: 'bad_input' };
    const key = crypto.randomBytes(6).toString('hex');
    const lesson = {
      key,
      trial: Boolean(trial),
      person: { id, name, relation, canWork, canKnow },
    };
    this._lesson = lesson;
    const ready = await this.worker.ready();
    if (this._lesson !== lesson) return { ok: false, reason: 'cancelled' };
    if (!ready.ok || !this.worker.teach(key, secs)) {
      this._lesson = null;
      return { ok: false, reason: ready.reason || 'unavailable' };
    }
    return { ok: true, lesson: key };
  }

  audio(lessonKey, pcm, rate) {
    if (!this._lesson || this._lesson.key !== lessonKey) {
      return { ok: false, reason: 'cancelled' };
    }
    return { ok: this.worker.audio(pcm, rate) };
  }

  async embedAudio(pcm, rate = 16000) {
    const ready = await this.worker.ready();
    if (!ready.ok) return { ok: false, reason: ready.reason || 'unavailable' };
    const reqId = crypto.randomBytes(6).toString('hex');
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this._embedPending.delete(reqId);
        resolve({ ok: false, reason: 'timeout' });
      }, 10000);
      this._embedPending.set(reqId, { resolve, timer });
      if (!this.worker.embed(reqId, pcm, rate)) {
        clearTimeout(timer);
        this._embedPending.delete(reqId);
        resolve({ ok: false, reason: 'bad_audio' });
      }
    });
  }

  cancel(lessonKey) {
    if (lessonKey && this._lesson && this._lesson.key !== lessonKey) {
      return { ok: true };
    }
    if (this._lesson) this.worker.cancel();
    this._lesson = null;
    return { ok: true };
  }

  _heard(ev) {
    if (ev.event === 'embed') {
      const pending = this._embedPending.get(ev.id);
      if (pending) {
        clearTimeout(pending.timer);
        this._embedPending.delete(ev.id);
        pending.resolve(ev);
      }
      return;
    }
    const lesson = this._lesson;
    if (!lesson) return;
    if (ev.event === 'gone') {
      this._lesson = null;
      if (typeof this._emit === 'function') {
        this._emit('voice-id:teach', { lesson: lesson.key, phase: 'failed', reason: 'unavailable' });
      }
      return;
    }
    if (ev.id !== lesson.key) return;
    if (ev.event === 'progress') {
      if (typeof this._emit === 'function') {
        this._emit('voice-id:teach', {
          lesson: lesson.key,
          phase: 'hearing',
          secs: Number(ev.secs) || 0,
          need: Number(ev.need) || 0,
          level: Number(ev.level) || 0,
          speaking: Boolean(ev.speaking),
        });
      }
      return;
    }
    if (ev.event === 'done') {
      this._lesson = null;
      if (ev.ok !== true) {
        if (typeof this._emit === 'function') {
          this._emit('voice-id:teach', { lesson: lesson.key, phase: 'failed', reason: 'mixed' });
        }
        return;
      }
      if (lesson.trial) {
        if (typeof this._emit === 'function') {
          this._emit('voice-id:teach', { lesson: lesson.key, phase: 'done', id: lesson.person.id });
        }
        return;
      }
      const saved = this.store.save({ ...lesson.person, templates: [ev.template] });
      if (!saved.ok) {
        if (typeof this._emit === 'function') {
          this._emit('voice-id:teach', { lesson: lesson.key, phase: 'failed', reason: saved.reason });
        }
        return;
      }
      if (typeof this._emit === 'function') {
        this._emit('voice-id:teach', { lesson: lesson.key, phase: 'done', id: saved.id });
      }
      this._changed(saved);
    }
  }

  forEngine(ownerName) {
    return this.store.forEngine(ownerName);
  }

  learned(person) {
    if (!person || typeof person !== 'object' || (person.id !== OWNER && !person.id)) {
      return { ok: false, reason: 'bad_input' };
    }
    const existed = this.store.status().people.some((p) => p.id === person.id);
    const res = this.store.save({
      id: person.id,
      name: person.name,
      relation: person.relation,
      canWork: Boolean(person.can_work),
      canKnow: Boolean(person.can_know),
      templates: person.templates,
    });
    if (res.ok && typeof this._emit === 'function') {
      this._emit('voice-id:changed', {
        status: this.status(),
        live: true,
        learned: { id: res.id, name: this.store.nameOf(res.id), first: !existed },
      });
    }
    return res;
  }

  close() {
    this._lesson = null;
    for (const p of this._embedPending.values()) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, reason: 'closed' });
    }
    this._embedPending.clear();
    this.worker.stop();
  }
}

module.exports = { VoiceIdService };
