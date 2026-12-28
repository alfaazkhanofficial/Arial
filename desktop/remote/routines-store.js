'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Local file-backed routines scheduler for ARIAL Remote (100% free, runs on PC).
 */
class RemoteRoutinesStore {
  constructor({ filePath, onRunRoutine } = {}) {
    this.filePath = filePath;
    this.onRunRoutine = onRunRoutine || (async () => {});
    this._timer = null;
    this._lastSlot = new Map();
  }

  _readAll() {
    try {
      if (!this.filePath || !fs.existsSync(this.filePath)) return [];
      const data = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  _writeAll(list) {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  list() {
    return this._readAll();
  }

  save(item) {
    if (!item || !item.id) return null;
    const list = this._readAll();
    const clean = {
      id: String(item.id),
      name: String(item.name || 'Routine').slice(0, 80),
      prompt: String(item.prompt || '').slice(0, 4000),
      schedule: item.schedule === 'weekly' ? 'weekly' : 'daily',
      runTime: /^\d{2}:\d{2}$/.test(String(item.runTime || '')) ? String(item.runTime) : '09:00',
      weekday: Number.isInteger(item.weekday) ? Math.max(0, Math.min(6, item.weekday)) : 1,
      status: item.status === 'paused' ? 'paused' : 'active',
      templateId: item.templateId ? String(item.templateId) : 'custom',
      lastRunAt: item.lastRunAt || null,
    };
    const idx = list.findIndex((x) => x.id === clean.id);
    if (idx >= 0) list[idx] = clean;
    else list.unshift(clean);
    this._writeAll(list);
    return clean;
  }

  remove(id) {
    const list = this._readAll();
    const next = list.filter((x) => x.id !== String(id));
    if (next.length !== list.length) {
      this._writeAll(next);
      return true;
    }
    return false;
  }

  async tick(now = new Date()) {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const hhmm = `${hh}:${mm}`;
    const slotKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()} ${hhmm}`;
    const dow = now.getDay();

    const list = this._readAll();
    let changed = false;
    for (const r of list) {
      if (r.status === 'paused') continue;
      if (r.runTime !== hhmm) continue;
      if (r.schedule === 'weekly' && r.weekday !== dow) continue;
      if (this._lastSlot.get(r.id) === slotKey) continue;
      this._lastSlot.set(r.id, slotKey);
      r.lastRunAt = now.getTime();
      changed = true;
      try {
        await this.onRunRoutine(r);
      } catch {}
    }
    if (changed) this._writeAll(list);
  }

  start() {
    if (this._timer) return;
    this._timer = setInterval(() => {
      this.tick().catch(() => {});
    }, 30_000);
    if (this._timer.unref) this._timer.unref();
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}

module.exports = { RemoteRoutinesStore };
