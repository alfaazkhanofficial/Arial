'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  FileMemory,
  MemoryError,
  parseNote,
  writeAtomic,
  globToRegExp,
  LIMITS,
  INDEX_FILE,
  VIRTUAL_ROOT,
  COMMANDS,
} = require('./store');

const FORBIDDEN_ERROR = 'Path must start with /memories, got:';

function createTempDir() {
  const tmpDir = path.join(os.tmpdir(), `stonic-filememory-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  return tmpDir;
}

function removeTempDir(dir) {
  try {
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {
    // ignore cleanup errors on Windows
  }
}

describe('FileMemory store test suite', () => {
  let tmpDir;
  let store;

  beforeEach(() => {
    tmpDir = createTempDir();
    store = new FileMemory({ dir: tmpDir });
    store.ensure();
  });

  afterEach(() => {
    removeTempDir(tmpDir);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 1. Path Resolution Tests
  // ══════════════════════════════════════════════════════════════════════════
  describe('1. resolve() specifications', () => {
    it('resolve(undefined) resolves to root /memories', () => {
      const res = store.resolve(undefined);
      assert.equal(res.rel, '');
      assert.equal(res.abs, store.dir);
      assert.equal(res.isRoot, true);
      assert.equal(res.isIndex, false);
      assert.equal(res.virtual, '/memories');
    });

    it('resolve("") resolves to root /memories', () => {
      const res = store.resolve('');
      assert.equal(res.rel, '');
      assert.equal(res.abs, store.dir);
      assert.equal(res.isRoot, true);
      assert.equal(res.isIndex, false);
      assert.equal(res.virtual, '/memories');
    });

    it('resolve("/") resolves to root /memories', () => {
      const res = store.resolve('/');
      assert.equal(res.rel, '');
      assert.equal(res.abs, store.dir);
      assert.equal(res.isRoot, true);
      assert.equal(res.isIndex, false);
      assert.equal(res.virtual, '/memories');
    });

    it('resolve("/memories") resolves to root /memories', () => {
      const res = store.resolve('/memories');
      assert.equal(res.rel, '');
      assert.equal(res.abs, store.dir);
      assert.equal(res.isRoot, true);
      assert.equal(res.isIndex, false);
      assert.equal(res.virtual, '/memories');
    });

    it('resolve("memories") resolves to root /memories', () => {
      const res = store.resolve('memories');
      assert.equal(res.rel, '');
      assert.equal(res.abs, store.dir);
      assert.equal(res.isRoot, true);
      assert.equal(res.isIndex, false);
      assert.equal(res.virtual, '/memories');
    });

    it('resolve("/memories/projects/ai.md") resolves to projects/ai.md', () => {
      const res = store.resolve('/memories/projects/ai.md');
      assert.equal(res.rel, 'projects/ai.md');
      assert.equal(res.abs, path.join(store.dir, 'projects', 'ai.md'));
      assert.equal(res.isRoot, false);
      assert.equal(res.isIndex, false);
      assert.equal(res.virtual, '/memories/projects/ai.md');
    });

    it('resolve("memories/notes.txt") resolves to notes.txt', () => {
      const res = store.resolve('memories/notes.txt');
      assert.equal(res.rel, 'notes.txt');
      assert.equal(res.abs, path.join(store.dir, 'notes.txt'));
      assert.equal(res.isRoot, false);
      assert.equal(res.isIndex, false);
      assert.equal(res.virtual, '/memories/notes.txt');
    });

    it('resolve with additional edge cases (null, whitespaces, trailing slashes, relative paths)', () => {
      const nullRes = store.resolve(null);
      assert.equal(nullRes.virtual, '/memories');
      assert.equal(nullRes.isRoot, true);

      const spacesRes = store.resolve('   ');
      assert.equal(spacesRes.virtual, '/memories');
      assert.equal(spacesRes.isRoot, true);

      const trailingSlash1 = store.resolve('/memories/');
      assert.equal(trailingSlash1.virtual, '/memories');
      assert.equal(trailingSlash1.isRoot, true);

      const trailingSlash2 = store.resolve('memories/');
      assert.equal(trailingSlash2.virtual, '/memories');
      assert.equal(trailingSlash2.isRoot, true);

      const bareFile = store.resolve('notes.txt');
      assert.equal(bareFile.virtual, '/memories/notes.txt');
      assert.equal(bareFile.rel, 'notes.txt');

      const slashFile = store.resolve('/notes.txt');
      assert.equal(slashFile.virtual, '/memories/notes.txt');
      assert.equal(slashFile.rel, 'notes.txt');

      const backslashFile = store.resolve('memories\\projects\\ai.md');
      assert.equal(backslashFile.virtual, '/memories/projects/ai.md');
      assert.equal(backslashFile.rel, 'projects/ai.md');

      const indexRes = store.resolve('/memories/MEMORY.md');
      assert.equal(indexRes.isIndex, true);
      assert.equal(indexRes.virtual, '/memories/MEMORY.md');
    });

    it('resolve rejects directory traversal and escapes without throwing forbidden message', () => {
      const escapeAttempts = ['..', '../outside.txt', '/memories/../outside.txt', 'memories/..', 'projects/../../outside.txt'];
      for (const attempt of escapeAttempts) {
        assert.throws(
          () => store.resolve(attempt),
          (err) => {
            assert.ok(err instanceof MemoryError);
            assert.ok(!err.message.includes(FORBIDDEN_ERROR), `Unexpected error message: ${err.message}`);
            assert.ok(err.message.includes('escape'));
            return true;
          }
        );
      }
    });

    it('resolve rejects invalid characters and reserved names without throwing forbidden message', () => {
      const invalidPaths = [
        'con',
        'aux.txt',
        'nul',
        '.hidden.md',
        'invalid:name.md',
        'bad|char.txt',
        'a/b/c/d/e/f/g/h', // nested too deep
      ];
      for (const p of invalidPaths) {
        assert.throws(
          () => store.resolve(p),
          (err) => {
            assert.ok(err instanceof MemoryError);
            assert.ok(!err.message.includes(FORBIDDEN_ERROR), `Unexpected error message: ${err.message}`);
            return true;
          }
        );
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 2. Command Tests (view, read, write, edit, delete with edge-case payloads)
  // ══════════════════════════════════════════════════════════════════════════
  describe('2. Commands: view, read, write, edit, delete with edge-case payloads', () => {
    // ── VIEW ───────────────────────────────────────────────────────────────
    describe('view command', () => {
      it('view on root directory (undefined, "", "/", "/memories", "memories")', async () => {
        const payloads = [
          { command: 'view' },
          { command: 'view', path: undefined },
          { command: 'view', path: '' },
          { command: 'view', path: '/' },
          { command: 'view', path: '/memories' },
          { command: 'view', path: 'memories' },
          { command: 'view', path: '/memories/' },
        ];

        for (const p of payloads) {
          const res = await store.command(p);
          assert.equal(res.ok, true);
          assert.ok(res.text.includes("/memories"));
          assert.ok(!res.text.includes(FORBIDDEN_ERROR));
        }
      });

      it('view on non-existent file returns ok: false without crashing', async () => {
        const res = await store.command({ command: 'view', path: '/memories/nonexistent.md' });
        assert.equal(res.ok, false);
        assert.ok(res.text.includes('does not exist'));
        assert.ok(!res.text.includes(FORBIDDEN_ERROR));
      });

      it('view on existing file returns numbered lines', async () => {
        await store.writeNote('/memories/doc.md', 'Line 1\nLine 2\nLine 3\n');
        const res = await store.command({ command: 'view', path: '/memories/doc.md' });
        assert.equal(res.ok, true);
        assert.ok(res.text.includes('Line 1'));
        assert.ok(res.text.includes('Line 2'));
        assert.ok(res.text.includes('Line 3'));
      });

      it('view with view_range edge cases (out of bounds, negative, partial)', async () => {
        await store.writeNote('/memories/lines.md', 'One\nTwo\nThree\nFour\nFive\n');

        const normalRange = await store.command({ command: 'view', path: '/memories/lines.md', view_range: [2, 4] });
        assert.equal(normalRange.ok, true);
        assert.ok(normalRange.text.includes('Two'));
        assert.ok(!normalRange.text.includes('One'));

        const negativeRange = await store.command({ command: 'view', path: '/memories/lines.md', view_range: [-10, 2] });
        assert.equal(negativeRange.ok, true);
        assert.ok(negativeRange.text.includes('One'));

        const endMinusOne = await store.command({ command: 'view', path: '/memories/lines.md', view_range: [3, -1] });
        assert.equal(endMinusOne.ok, true);
        assert.ok(endMinusOne.text.includes('Three'));
        assert.ok(endMinusOne.text.includes('Five'));

        const invalidRange = await store.command({ command: 'view', path: '/memories/lines.md', view_range: 'invalid' });
        assert.equal(invalidRange.ok, true);
        assert.ok(invalidRange.text.includes('One'));
      });
    });

    // ── READ ───────────────────────────────────────────────────────────────
    describe('read command and method', () => {
      it('direct store.read() on root paths returns ok: false gracefully', () => {
        const edgePaths = [undefined, '', '/', '/memories', 'memories', null];
        for (const p of edgePaths) {
          const res = store.read(p);
          assert.equal(res.ok, false);
          assert.ok(!res.text.includes(FORBIDDEN_ERROR));
        }
      });

      it('direct store.read() on existing note reads full raw text', async () => {
        const content = '---\nname: test-note\n---\nHello from test note!';
        await store.writeNote('/memories/test-note.md', content);

        const res1 = store.read('/memories/test-note.md');
        assert.equal(res1.ok, true);
        assert.ok(res1.text.includes('Hello from test note!'));

        // Also test relative path resolution
        const res2 = store.read('memories/test-note.md');
        assert.equal(res2.ok, true);
        assert.ok(res2.text.includes('Hello from test note!'));

        const res3 = store.read('test-note.md');
        assert.equal(res3.ok, true);
        assert.ok(res3.text.includes('Hello from test note!'));
      });

      it('command({ command: "read" }) views note or root without error', async () => {
        await store.writeNote('/memories/read-cmd.md', 'Read command content');
        const fileRes = await store.command({ command: 'read', path: '/memories/read-cmd.md' });
        assert.equal(fileRes.ok, true);
        assert.ok(fileRes.text.includes('Read command content'));

        // read on root lists directory (like view)
        const rootRes = await store.command({ command: 'read', path: '' });
        assert.equal(rootRes.ok, true);
        assert.ok(rootRes.text.includes('/memories'));
      });
    });

    // ── WRITE / CREATE ─────────────────────────────────────────────────────
    describe('write and create commands and methods', () => {
      it('command create on root throws/returns error gracefully', async () => {
        const rootPayloads = [
          { command: 'create' },
          { command: 'create', path: undefined },
          { command: 'create', path: '' },
          { command: 'create', path: '/' },
          { command: 'create', path: '/memories' },
          { command: 'create', path: 'memories' },
        ];
        for (const p of rootPayloads) {
          const res = await store.command(p);
          assert.equal(res.ok, false);
          assert.ok(!res.text.includes(FORBIDDEN_ERROR));
        }
      });

      it('command create successfully creates note and fails if already exists', async () => {
        const res1 = await store.command({
          command: 'create',
          path: '/memories/created.md',
          file_text: 'Initial creation text',
        });
        assert.equal(res1.ok, true);
        assert.ok(res1.text.includes('File created successfully'));

        // duplicate create
        const res2 = await store.command({
          command: 'create',
          path: '/memories/created.md',
          file_text: 'Duplicate creation attempt',
        });
        assert.equal(res2.ok, false);
        assert.ok(res2.text.includes('already exists'));
        assert.ok(!res2.text.includes(FORBIDDEN_ERROR));
      });

      it('command create with relative path without leading slash', async () => {
        const res = await store.command({
          command: 'create',
          path: 'memories/relative-created.md',
          file_text: 'Created via relative path',
        });
        assert.equal(res.ok, true);
        assert.equal(res.changed, '/memories/relative-created.md');
      });

      it('command write creates new note or updates existing note', async () => {
        const res1 = await store.command({
          command: 'write',
          path: '/memories/written.md',
          file_text: 'First version',
        });
        assert.equal(res1.ok, true);

        const res2 = await store.command({
          command: 'write',
          path: '/memories/written.md',
          file_text: 'Second version updated',
        });
        assert.equal(res2.ok, true);

        const readRes = store.read('/memories/written.md');
        assert.equal(readRes.ok, true);
        assert.ok(readRes.text.includes('Second version updated'));
      });

      it('direct store.writeNote() handles root and valid paths', async () => {
        // root edge cases
        const bad1 = await store.writeNote(undefined, 'text');
        assert.equal(bad1.ok, false);
        assert.ok(!bad1.text.includes(FORBIDDEN_ERROR));

        const bad2 = await store.writeNote('/memories', 'text');
        assert.equal(bad2.ok, false);
        assert.ok(!bad2.text.includes(FORBIDDEN_ERROR));

        // valid note
        const good = await store.writeNote('notes.txt', 'Direct note write');
        assert.equal(good.ok, true);
        assert.equal(good.changed, '/memories/notes.txt');

        // oversized note (> LIMITS.fileChars)
        const huge = await store.writeNote('huge.txt', 'x'.repeat(LIMITS.fileChars + 10));
        assert.equal(huge.ok, false);
        assert.ok(huge.text.includes('characters; the limit is'));
      });

      it('writeNote adds frontmatter metadata stamping', async () => {
        const raw = '---\nname: my-fact\ndescription: A simple fact\nmetadata:\n  type: user\n---\nBody of fact.';
        await store.writeNote('/memories/fact.md', raw, { sessionId: 'session-xyz' });

        const readBack = store.read('/memories/fact.md').text;
        assert.ok(readBack.includes('node_type: memory'));
        assert.ok(readBack.includes('originSessionId: session-xyz'));
        assert.ok(readBack.includes('modified:'));
      });
    });

    // ── EDIT (str_replace, insert, edit) ───────────────────────────────────
    describe('edit commands (str_replace, insert, edit)', () => {
      beforeEach(async () => {
        await store.writeNote('/memories/editable.md', 'alpha\nbeta\ngamma\nduplicate\nduplicate\n');
      });

      it('str_replace on non-existent file or root fails cleanly', async () => {
        const r1 = await store.command({ command: 'str_replace', path: undefined, old_str: 'a', new_str: 'b' });
        assert.equal(r1.ok, false);
        assert.ok(!r1.text.includes(FORBIDDEN_ERROR));

        const r2 = await store.command({ command: 'str_replace', path: '/memories/ghost.md', old_str: 'a', new_str: 'b' });
        assert.equal(r2.ok, false);
        assert.ok(r2.text.includes('does not exist'));
      });

      it('str_replace fails on non-matching or ambiguous old_str', async () => {
        const noMatch = await store.command({
          command: 'str_replace',
          path: '/memories/editable.md',
          old_str: 'nonexistent-string',
          new_str: 'replacement',
        });
        assert.equal(noMatch.ok, false);
        assert.ok(noMatch.text.includes('did not appear verbatim'));

        const multiMatch = await store.command({
          command: 'str_replace',
          path: '/memories/editable.md',
          old_str: 'duplicate',
          new_str: 'single',
        });
        assert.equal(multiMatch.ok, false);
        assert.ok(multiMatch.text.includes('Multiple occurrences'));
      });

      it('str_replace replaces unique string and returns snippet', async () => {
        const res = await store.command({
          command: 'str_replace',
          path: '/memories/editable.md',
          old_str: 'beta',
          new_str: 'BETA_MODIFIED',
        });
        assert.equal(res.ok, true);
        assert.ok(res.text.includes('The memory file has been edited.'));
        assert.ok(res.text.includes('BETA_MODIFIED'));
      });

      it('insert fails on root or invalid line numbers', async () => {
        const r1 = await store.command({ command: 'insert', path: undefined, insert_line: 0, insert_text: 'x' });
        assert.equal(r1.ok, false);
        assert.ok(!r1.text.includes(FORBIDDEN_ERROR));

        const r2 = await store.command({ command: 'insert', path: '/memories/editable.md', insert_line: -1, insert_text: 'x' });
        assert.equal(r2.ok, false);
        assert.ok(r2.text.includes('Invalid `insert_line` parameter'));

        const r3 = await store.command({ command: 'insert', path: '/memories/editable.md', insert_line: 9999, insert_text: 'x' });
        assert.equal(r3.ok, false);
        assert.ok(r3.text.includes('Invalid `insert_line` parameter'));
      });

      it('insert successfully inserts line at given position', async () => {
        const res = await store.command({
          command: 'insert',
          path: '/memories/editable.md',
          insert_line: 1,
          insert_text: 'INSERTED_AT_LINE_1',
        });
        assert.equal(res.ok, true);
        const text = store.read('/memories/editable.md').text;
        assert.ok(text.includes('INSERTED_AT_LINE_1'));
      });

      it('command "edit" delegates to str_replace or insert', async () => {
        const replaceRes = await store.command({
          command: 'edit',
          path: '/memories/editable.md',
          old_str: 'gamma',
          new_str: 'GAMMA_REPLACED',
        });
        assert.equal(replaceRes.ok, true);
        assert.ok(store.read('/memories/editable.md').text.includes('GAMMA_REPLACED'));

        const insertRes = await store.command({
          command: 'edit',
          path: '/memories/editable.md',
          insert_line: 0,
          insert_text: 'PREPENDED_LINE',
        });
        assert.equal(insertRes.ok, true);
        assert.ok(store.read('/memories/editable.md').text.includes('PREPENDED_LINE'));
      });
    });

    // ── DELETE ─────────────────────────────────────────────────────────────
    describe('delete command and method', () => {
      it('command delete on root fails cleanly with cannot delete root message', async () => {
        const rootPayloads = [
          { command: 'delete' },
          { command: 'delete', path: undefined },
          { command: 'delete', path: '' },
          { command: 'delete', path: '/' },
          { command: 'delete', path: '/memories' },
          { command: 'delete', path: 'memories' },
        ];
        for (const p of rootPayloads) {
          const res = await store.command(p);
          assert.equal(res.ok, false);
          assert.ok(res.text.includes('Cannot delete the /memories directory itself'));
          assert.ok(!res.text.includes(FORBIDDEN_ERROR));
        }
      });

      it('command delete on non-existent note returns error', async () => {
        const res = await store.command({ command: 'delete', path: '/memories/missing.md' });
        assert.equal(res.ok, false);
        assert.ok(res.text.includes('does not exist'));
      });

      it('command delete removes existing file', async () => {
        await store.writeNote('/memories/trash.md', 'To be deleted');
        assert.equal(fs.existsSync(path.join(store.dir, 'trash.md')), true);

        const res = await store.command({ command: 'delete', path: '/memories/trash.md' });
        assert.equal(res.ok, true);
        assert.ok(res.text.includes('Successfully deleted'));
        assert.equal(fs.existsSync(path.join(store.dir, 'trash.md')), false);
      });

      it('direct store.deleteNote() fails on root and MEMORY.md, succeeds on note', async () => {
        const bad1 = await store.deleteNote(undefined);
        assert.equal(bad1.ok, false);
        assert.ok(!bad1.text.includes(FORBIDDEN_ERROR));

        const bad2 = await store.deleteNote('/memories');
        assert.equal(bad2.ok, false);
        assert.ok(!bad2.text.includes(FORBIDDEN_ERROR));

        // Attempt deleting index
        fs.writeFileSync(path.join(store.dir, INDEX_FILE), '# Index\n');
        const badIndex = await store.deleteNote('/memories/MEMORY.md');
        assert.equal(badIndex.ok, false);
        assert.ok(badIndex.text.includes('The index cannot be deleted from here'));

        // Delete valid note
        await store.writeNote('/memories/item.md', 'Item to delete');
        const good = await store.deleteNote('/memories/item.md');
        assert.equal(good.ok, true);
        assert.equal(fs.existsSync(path.join(store.dir, 'item.md')), false);
      });
    });

    // ── RENAME & GREP ──────────────────────────────────────────────────────
    describe('rename and grep', () => {
      it('command rename edge cases (missing paths, root, duplicate destination)', async () => {
        const r1 = await store.command({ command: 'rename', old_path: undefined, new_path: '/memories/x.md' });
        assert.equal(r1.ok, false);
        assert.ok(r1.text.includes('Cannot rename the /memories directory itself'));

        const r2 = await store.command({ command: 'rename', old_path: '/memories/a.md', new_path: undefined });
        assert.equal(r2.ok, false);
        assert.ok(r2.text.includes('already exists'));

        await store.writeNote('/memories/orig.md', 'Original');
        const rSuccess = await store.command({ command: 'rename', old_path: '/memories/orig.md', new_path: '/memories/renamed.md' });
        assert.equal(rSuccess.ok, true);
        assert.equal(fs.existsSync(path.join(store.dir, 'orig.md')), false);
        assert.equal(fs.existsSync(path.join(store.dir, 'renamed.md')), true);
      });

      it('grep edge cases (empty pattern, invalid regex, edge paths)', async () => {
        const emptyPat = store.grep({ pattern: '' });
        assert.equal(emptyPat.ok, false);
        assert.ok(emptyPat.text.includes('pattern is required'));

        const invRegex = store.grep({ pattern: '(?[' });
        assert.equal(invRegex.ok, false);
        assert.ok(invRegex.text.includes('invalid regular expression'));

        await store.writeNote('/memories/searchable.md', 'Hello World\nSearchable content\nGoodbye');
        const grepHit = store.grep({ pattern: 'Searchable', path: undefined });
        assert.equal(grepHit.ok, true);
        assert.ok(grepHit.text.includes('searchable.md'));

        const grepCount = store.grep({ pattern: 'Searchable', output_mode: 'count' });
        assert.equal(grepCount.ok, true);
        assert.ok(grepCount.text.includes('1 total occurrence'));

        const grepContent = store.grep({ pattern: 'Searchable', output_mode: 'content' });
        assert.equal(grepContent.ok, true);
        assert.ok(grepContent.text.includes('Searchable content'));
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 3. Strict Verification: NO scenario throws 'Path must start with /memories, got:'
  // ══════════════════════════════════════════════════════════════════════════
  describe('3. Strict Verification: Ensure NO scenario throws "Path must start with /memories, got:"', () => {
    it('comprehensive fuzzing of resolve() with varied inputs never throws forbidden message', () => {
      const inputs = [
        undefined,
        null,
        '',
        ' ',
        '   ',
        '/',
        '//',
        '///',
        '\\',
        '\\\\',
        'memories',
        '/memories',
        '/memories/',
        'memories/',
        '//memories//',
        'memories/notes.txt',
        '/memories/notes.txt',
        '/memories/projects/ai.md',
        'projects/ai.md',
        '/projects/ai.md',
        'notes.txt',
        '/notes.txt',
        'sub/folder/file.md',
        '/memories/a/b/c/d/e/file.md',
        'MEMORY.md',
        '/memories/MEMORY.md',
        'memories/MEMORY.md',
        'foo%20bar.md',
        '/memories/foo%20bar.md',
        // traversal and bad names should throw MemoryError, but NEVER FORBIDDEN_ERROR
        '..',
        '../foo',
        '/memories/../foo',
        'memories/..',
        'con',
        'aux',
        'nul',
        '.hidden',
        'bad:char',
        'a/b/c/d/e/f/g/h',
      ];

      for (const input of inputs) {
        try {
          const res = store.resolve(input);
          assert.ok(res.virtual.startsWith('/memories'));
        } catch (err) {
          assert.ok(
            !err.message.includes(FORBIDDEN_ERROR),
            `FAILED for input "${input}": threw forbidden message "${err.message}"`
          );
        }
      }
    });

    it('all commands with undefined, empty, or relative paths never return forbidden error', async () => {
      const pathVariations = [
        undefined,
        '',
        '/',
        '/memories',
        'memories',
        'memories/',
        '/memories/',
        'notes.txt',
        'memories/notes.txt',
        '/memories/projects/ai.md',
      ];

      for (const p of pathVariations) {
        // view
        const viewRes = await store.command({ command: 'view', path: p });
        assert.ok(!viewRes.text.includes(FORBIDDEN_ERROR), `view failed on path "${p}": ${viewRes.text}`);

        // read command
        const readCmdRes = await store.command({ command: 'read', path: p });
        assert.ok(!readCmdRes.text.includes(FORBIDDEN_ERROR), `read cmd failed on path "${p}": ${readCmdRes.text}`);

        // direct read
        const directReadRes = store.read(p);
        assert.ok(!directReadRes.text.includes(FORBIDDEN_ERROR), `direct read failed on path "${p}": ${directReadRes.text}`);

        // create
        const createRes = await store.command({ command: 'create', path: p, file_text: 'content' });
        assert.ok(!createRes.text.includes(FORBIDDEN_ERROR), `create failed on path "${p}": ${createRes.text}`);

        // write command
        const writeCmdRes = await store.command({ command: 'write', path: p, file_text: 'content' });
        assert.ok(!writeCmdRes.text.includes(FORBIDDEN_ERROR), `write cmd failed on path "${p}": ${writeCmdRes.text}`);

        // direct writeNote
        const writeNoteRes = await store.writeNote(p, 'content');
        assert.ok(!writeNoteRes.text.includes(FORBIDDEN_ERROR), `writeNote failed on path "${p}": ${writeNoteRes.text}`);

        // str_replace
        const strReplaceRes = await store.command({ command: 'str_replace', path: p, old_str: 'x', new_str: 'y' });
        assert.ok(!strReplaceRes.text.includes(FORBIDDEN_ERROR), `str_replace failed on path "${p}": ${strReplaceRes.text}`);

        // insert
        const insertRes = await store.command({ command: 'insert', path: p, insert_line: 0, insert_text: 'line' });
        assert.ok(!insertRes.text.includes(FORBIDDEN_ERROR), `insert failed on path "${p}": ${insertRes.text}`);

        // edit command
        const editRes = await store.command({ command: 'edit', path: p, old_str: 'x', new_str: 'y' });
        assert.ok(!editRes.text.includes(FORBIDDEN_ERROR), `edit failed on path "${p}": ${editRes.text}`);

        // delete command
        const deleteCmdRes = await store.command({ command: 'delete', path: p });
        assert.ok(!deleteCmdRes.text.includes(FORBIDDEN_ERROR), `delete cmd failed on path "${p}": ${deleteCmdRes.text}`);

        // direct deleteNote
        const deleteNoteRes = await store.deleteNote(p);
        assert.ok(!deleteNoteRes.text.includes(FORBIDDEN_ERROR), `deleteNote failed on path "${p}": ${deleteNoteRes.text}`);

        // grep
        const grepRes = store.grep({ pattern: 'test', path: p });
        assert.ok(!grepRes.text.includes(FORBIDDEN_ERROR), `grep failed on path "${p}": ${grepRes.text}`);
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 4. Indexing, Scanning, and Additional Store Behaviors
  // ══════════════════════════════════════════════════════════════════════════
  describe('4. Store auxiliary features (scan, ensureIndex, addPointers, removePointers, stats, bulkWrite)', () => {
    it('scan and stats return correct counts and metadata', async () => {
      assert.deepEqual(store.stats(), { notes: 0, bytes: 0 });

      await store.writeNote('/memories/alpha.md', '---\nname: alpha-note\ndescription: First alpha\n---\nBody');
      await store.writeNote('/memories/beta.md', '---\nname: beta-note\ndescription: Second beta\n---\nBody 2');

      const notes = store.scan();
      assert.equal(notes.length, 2);

      const stats = store.stats();
      assert.equal(stats.notes, 2);
      assert.ok(stats.bytes > 0);

      const list = store.list();
      assert.equal(list.length, 2);
      assert.ok(list.some((n) => n.name === 'alpha-note'));
    });

    it('ensureIndex backfills MEMORY.md from notes', async () => {
      fs.writeFileSync(
        path.join(store.dir, 'gamma.md'),
        '---\nname: gamma\ndescription: Gamma description\n---\nBody',
        'utf8'
      );
      assert.equal(fs.existsSync(store.indexPath), false);

      const created = store.ensureIndex();
      assert.equal(created, true);
      assert.equal(fs.existsSync(store.indexPath), true);

      const indexText = store.readIndex();
      assert.ok(indexText.includes('[gamma](gamma.md) — Gamma description'));
    });

    it('addPointers and removePointers manipulate index entries cleanly', async () => {
      fs.writeFileSync(store.indexPath, '# My Index\n\n- [existing](existing.md) — Existing note\n');

      const added = store.addPointers([{ rel: 'new-one.md', description: 'New note pointer' }]);
      assert.equal(added, 1);
      assert.ok(store.readIndex().includes('[new-one](new-one.md)'));

      // Do not duplicate if already exists
      const reAdd = store.addPointers([{ rel: 'new-one.md', description: 'Duplicate' }]);
      assert.equal(reAdd, 0);

      // Remove pointer
      const removed = store.removePointers('new-one.md');
      assert.equal(removed, 1);
      assert.ok(!store.readIndex().includes('new-one.md'));
    });

    it('bulkWrite writes multiple notes and handles invalid paths in batch', async () => {
      const res = await store.bulkWrite([
        { rel: 'valid1.md', text: 'Valid note 1' },
        { rel: 'valid2.md', text: 'Valid note 2' },
        { rel: '../invalid.md', text: 'Bad note' },
      ]);

      assert.equal(res.written, 2);
      assert.equal(res.failed.length, 1);
      assert.equal(res.failed[0].rel, '../invalid.md');
      assert.ok(!res.failed[0].error.includes(FORBIDDEN_ERROR));
    });

    it('atomic writing and parseNote helper', () => {
      const parsed = parseNote('---\nname: test\ndescription: my desc\nmetadata:\n  type: reference\n---\nHello world');
      assert.equal(parsed.name, 'test');
      assert.equal(parsed.description, 'my desc');
      assert.equal(parsed.type, 'reference');
      assert.equal(parsed.body, 'Hello world');

      const file = path.join(tmpDir, 'atomic.txt');
      writeAtomic(file, 'atomic data');
      assert.equal(fs.readFileSync(file, 'utf8'), 'atomic data');
    });

    it('globToRegExp matches patterns properly', () => {
      const re1 = globToRegExp('*.md');
      assert.ok(re1.test('test.md'));
      assert.ok(!re1.test('test.txt'));

      const re2 = globToRegExp('{a,b}*.md');
      assert.ok(re2.test('apple.md'));
      assert.ok(re2.test('banana.md'));
      assert.ok(!re2.test('cherry.md'));
    });
  });
});
