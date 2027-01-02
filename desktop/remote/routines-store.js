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
      lastError: item.lastError ? String(item.lastError).slice(0, 400) : null,
      runCount: Number.isFinite(Number(item.runCount)) ? Math.max(0, Number(item.runCount)) : 0,
      runs: Array.isArray(item.runs) ? item.runs.slice(0, 15) : [],
    };
    const idx = list.findIndex((x) => x.id === clean.id);
    if (idx >= 0) {
      const prev = list[idx];
      if (!Array.isArray(item.runs) && Array.isArray(prev.runs)) clean.runs = prev.runs.slice(0, 15);
      if (!Number.isFinite(Number(item.runCount)) && Number.isFinite(Number(prev.runCount))) clean.runCount = prev.runCount;
      list[idx] = clean;
    } else list.unshift(clean);
    this._writeAll(list);
    return clean;
  }

  recordRun(id, { status = 'done', text = '', error = null, at = Date.now() } = {}) {
    const list = this._readAll();
    const target = list.find((x) => x.id === String(id));
    if (!target) return null;
    const prevRuns = Array.isArray(target.runs) ? target.runs : [];
    const entry = {
      id: `${at}-${Math.random().toString(36).slice(2, 8)}`,
      at: Number(at) || Date.now(),
      status: status === 'failed' ? 'failed' : 'done',
      text: String(text || '').slice(0, 6000),
      error: error ? String(error).slice(0, 400) : null,
    };
    target.lastRunAt = entry.at;
    target.lastError = entry.error;
    target.runCount = (Number(target.runCount) || 0) + 1;
    target.runs = [entry, ...prevRuns].slice(0, 15);
    this._writeAll(list);
    return target;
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
