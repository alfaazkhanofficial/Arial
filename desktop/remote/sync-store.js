'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function openSqlite(dbPath) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    const db = new BetterSqlite3(dbPath);
    db.pragma('journal_mode = WAL');
    return { db, mode: 'better-sqlite3' };
  } catch {}
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL;');
    return { db, mode: 'node-sqlite' };
  } catch {}
  return { db: null, mode: 'json' };
}

class RemoteSyncStore {
  constructor({ dbPath } = {}) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.dbPath = dbPath;
    this.jsonPath = `${dbPath}.json`;
    const { db, mode } = openSqlite(dbPath);
    this.db = db;
    this.mode = mode;

    if (this.mode === 'json') {
      this._items = new Map();
      this._loadJson();
      return;
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK(kind IN ('note', 'todo')),
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        due_at INTEGER,
        done INTEGER NOT NULL DEFAULT 0,
        pinned INTEGER NOT NULL DEFAULT 0,
        focus INTEGER NOT NULL DEFAULT 0,
        recurrence TEXT,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        rev INTEGER NOT NULL,
        origin_device TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_items_rev ON items(rev);
    `);
    for (const colDef of [
      'pinned INTEGER NOT NULL DEFAULT 0',
      'focus INTEGER NOT NULL DEFAULT 0',
      'recurrence TEXT',
    ]) {
      try {
        this.db.exec(`ALTER TABLE items ADD COLUMN ${colDef};`);
      } catch {}
    }
  }

  _loadJson() {
    try {
      if (fs.existsSync(this.jsonPath)) {
        const arr = JSON.parse(fs.readFileSync(this.jsonPath, 'utf8'));
        if (Array.isArray(arr)) {
          for (const row of arr) {
            if (row && row.id) this._items.set(String(row.id), row);
          }
        }
      }
    } catch {}
  }

  _saveJson() {
    try {
      fs.writeFileSync(this.jsonPath, JSON.stringify([...this._items.values()], null, 2), 'utf8');
    } catch {}
  }

  _nextRev() {
    if (this.mode === 'json') {
      let maxRev = 0;
      for (const r of this._items.values()) {
        if (Number(r.rev || 0) > maxRev) maxRev = Number(r.rev || 0);
      }
      return maxRev + 1;
    }
    const row = this.db.prepare('SELECT COALESCE(MAX(rev), 0) AS maxRev FROM items').get();
    return Number(row?.maxRev || 0) + 1;
  }

  pullSince(sinceRev = 0) {
    const since = Number(sinceRev) || 0;
    if (this.mode === 'json') {
      const rows = [...this._items.values()]
        .filter((r) => Number(r.rev || 0) > since)
        .sort((a, b) => Number(a.rev || 0) - Number(b.rev || 0));
      const maxRev = rows.length ? Number(rows[rows.length - 1].rev || 0) : since;
      return {
        rev: maxRev,
        items: rows.map((r) => ({
          ...r,
          done: Boolean(r.done),
          pinned: Boolean(r.pinned),
          focus: Boolean(r.focus),
          recurrence: r.recurrence ?? null,
        })),
      };
    }
    const rows = this.db.prepare('SELECT * FROM items WHERE rev > ? ORDER BY rev ASC').all(since);
    const maxRev = rows.length ? rows[rows.length - 1].rev : since;
    return {
      rev: maxRev,
      items: rows.map((r) => ({
        ...r,
        done: Boolean(r.done),
        pinned: Boolean(r.pinned),
        focus: Boolean(r.focus),
        recurrence: r.recurrence ?? null,
      })),
    };
  }

  pushItems(incomingItems = [], originDevice = 'phone') {
    if (this.mode === 'json') {
      const changed = [];
      let nextRev = this._nextRev();
      for (const item of incomingItems) {
        if (!item || !item.id) continue;
        const existing = this._items.get(String(item.id));
        const incomingUpdated = Number(item.updated_at || Date.now());
        if (existing && existing.origin_device !== originDevice && Number(existing.rev || 0) > Number(item.base_rev || 0)) {
          const incomingWins = incomingUpdated >= Number(existing.updated_at || 0);
          const losingBody = incomingWins ? existing.body : String(item.body || '');
          const winningBody = incomingWins ? String(item.body || '') : existing.body;
          if (losingBody && losingBody !== winningBody) {
            const conflictRow = {
              id: crypto.randomUUID(),
              kind: 'note',
              title: `${existing.title || item.title || 'Note'} (Conflicted copy)`,
              body: losingBody,
              due_at: null,
              done: false,
              pinned: false,
              focus: false,
              recurrence: null,
              updated_at: Date.now(),
              deleted_at: null,
              rev: nextRev++,
              origin_device: 'pc',
            };
            this._items.set(conflictRow.id, conflictRow);
            changed.push({ ...conflictRow });
          }
          if (!incomingWins) continue;
        }
        const row = {
          id: String(item.id),
          kind: item.kind === 'todo' ? 'todo' : 'note',
          title: String(item.title || ''),
          body: String(item.body || ''),
          due_at: item.due_at ?? null,
          done: Boolean(item.done),
          pinned: Boolean(item.pinned),
          focus: Boolean(item.focus),
          recurrence: item.recurrence ? String(item.recurrence) : null,
          updated_at: incomingUpdated,
          deleted_at: item.deleted_at ?? null,
          rev: nextRev++,
          origin_device: String(item.origin_device || originDevice),
        };
        this._items.set(row.id, row);
        changed.push({ ...row });
      }
      this._saveJson();
      return { rev: this._nextRev() - 1, items: changed };
    }

    const selectStmt = this.db.prepare('SELECT * FROM items WHERE id = ?');
    const upsertStmt = this.db.prepare(`
      INSERT INTO items (id, kind, title, body, due_at, done, pinned, focus, recurrence, updated_at, deleted_at, rev, origin_device)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        kind = excluded.kind, title = excluded.title, body = excluded.body, due_at = excluded.due_at,
        done = excluded.done, pinned = excluded.pinned, focus = excluded.focus, recurrence = excluded.recurrence,
        updated_at = excluded.updated_at, deleted_at = excluded.deleted_at,
        rev = excluded.rev, origin_device = excluded.origin_device
    `);
    const changed = [];
    const execute = () => {
      let nextRev = this._nextRev();
      for (const item of incomingItems) {
        if (!item || !item.id) continue;
        const existing = selectStmt.get(item.id);
        const incomingUpdated = Number(item.updated_at || Date.now());
        if (existing && existing.origin_device !== originDevice && existing.rev > Number(item.base_rev || 0)) {
          const incomingWins = incomingUpdated >= existing.updated_at;
          const losingBody = incomingWins ? existing.body : String(item.body || '');
          const winningBody = incomingWins ? String(item.body || '') : existing.body;
          if (losingBody && losingBody !== winningBody) {
            const conflictRow = {
              id: crypto.randomUUID(), kind: 'note', title: `${existing.title || item.title || 'Note'} (Conflicted copy)`,
              body: losingBody, due_at: null, done: 0, pinned: 0, focus: 0, recurrence: null,
              updated_at: Date.now(), deleted_at: null, rev: nextRev++, origin_device: 'pc',
            };
            upsertStmt.run(
              conflictRow.id, conflictRow.kind, conflictRow.title, conflictRow.body, conflictRow.due_at,
              conflictRow.done, conflictRow.pinned, conflictRow.focus, conflictRow.recurrence,
              conflictRow.updated_at, conflictRow.deleted_at, conflictRow.rev, conflictRow.origin_device
            );
            changed.push({ ...conflictRow, done: false, pinned: false, focus: false });
          }
          if (!incomingWins) continue;
        }
        const row = {
          id: String(item.id), kind: item.kind === 'todo' ? 'todo' : 'note', title: String(item.title || ''),
          body: String(item.body || ''), due_at: item.due_at ?? null, done: item.done ? 1 : 0,
          pinned: item.pinned ? 1 : 0, focus: item.focus ? 1 : 0,
          recurrence: item.recurrence ? String(item.recurrence) : null,
          updated_at: incomingUpdated, deleted_at: item.deleted_at ?? null, rev: nextRev++,
          origin_device: String(item.origin_device || originDevice),
        };
        upsertStmt.run(
          row.id, row.kind, row.title, row.body, row.due_at, row.done, row.pinned, row.focus, row.recurrence,
          row.updated_at, row.deleted_at, row.rev, row.origin_device
        );
        changed.push({ ...row, done: Boolean(row.done), pinned: Boolean(row.pinned), focus: Boolean(row.focus) });
      }
    };
    if (this.mode === 'better-sqlite3') {
      this.db.transaction(execute)();
    } else {
      this.db.exec('BEGIN');
      try { execute(); this.db.exec('COMMIT'); } catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
    }
    const latest = this.db.prepare('SELECT COALESCE(MAX(rev), 0) AS maxRev FROM items').get();
    return { rev: Number(latest?.maxRev || 0), items: changed };
  }

  purgeExpiredTombstones(now = Date.now()) {
    if (this.mode === 'json') {
      const cutoff = now - TOMBSTONE_TTL_MS;
      let removed = 0;
      for (const [id, r] of this._items.entries()) {
        if (r.deleted_at != null && Number(r.deleted_at) < cutoff) {
          this._items.delete(id);
          removed += 1;
        }
      }
      if (removed > 0) this._saveJson();
      return removed;
    }
    return this.db.prepare('DELETE FROM items WHERE deleted_at IS NOT NULL AND deleted_at < ?').run(now - TOMBSTONE_TTL_MS).changes;
  }

  close() {
    if (this.db) this.db.close();
  }
}

module.exports = { RemoteSyncStore, TOMBSTONE_TTL_MS };
