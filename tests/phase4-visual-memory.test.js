'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  createVisualMemoryService,
  readExifOrientation,
  orientBitmap,
  encodeMemoryPhoto,
  thumbnailDataUrl,
  MAX_INPUT_BYTES,
  dateFromName,
} = require('../electron/services/visual-memory');
const { FileMemory, MemoryError, noteImageName } = require('../electron/services/file-memory/store');

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'arial-phase4-vm-'));
}

function buildJpegWithExifOrientation(orientation, bigEndian = false) {
  // Minimal JPEG SOI + APP1 ("Exif\0\0" + TIFF header + IFD0 with 1 entry tag=274 type=3 value=orientation) + EOI
  const tiff = Buffer.alloc(26);
  tiff.write(bigEndian ? 'MM' : 'II', 0, 'latin1');
  if (bigEndian) {
    tiff.writeUInt16BE(42, 2);
    tiff.writeUInt32BE(8, 4);
    tiff.writeUInt16BE(1, 8); // IFD count
    tiff.writeUInt16BE(274, 10); // Orientation tag
    tiff.writeUInt16BE(3, 12); // SHORT
    tiff.writeUInt32BE(1, 14);
    tiff.writeUInt16BE(orientation, 18);
    tiff.writeUInt32BE(0, 22);
  } else {
    tiff.writeUInt16LE(42, 2);
    tiff.writeUInt32LE(8, 4);
    tiff.writeUInt16LE(1, 8);
    tiff.writeUInt16LE(274, 10);
    tiff.writeUInt16LE(3, 12);
    tiff.writeUInt32LE(1, 14);
    tiff.writeUInt16LE(orientation, 18);
    tiff.writeUInt32LE(0, 22);
  }

  const app1Header = Buffer.alloc(10);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(2 + 6 + tiff.length, 2);
  app1Header.write('Exif\0\0', 4, 'latin1');

  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1Header,
    tiff,
    Buffer.from([0xff, 0xd9]),
  ]);
}

describe('Phase 4 Modular Visual Memory, EXIF Photo Codec & Photo Guard', () => {
  it('reads EXIF orientation (II & MM) and orients bitmaps across all 8 transforms', () => {
    for (let o = 1; o <= 8; o += 1) {
      assert.equal(readExifOrientation(buildJpegWithExifOrientation(o, false)), o);
      assert.equal(readExifOrientation(buildJpegWithExifOrientation(o, true)), o);
    }
    assert.equal(readExifOrientation(Buffer.from([0x89, 0x50, 0x4e, 0x47])), 1);

    // 2x1 bitmap: pixel(0,0)=Red [255,0,0,255], pixel(1,0)=Blue [0,0,255,255]
    const bmp = Buffer.from([255, 0, 0, 255, 0, 0, 255, 255]);
    const flipX = orientBitmap(bmp, 2, 1, 2);
    assert.equal(flipX.width, 2);
    assert.equal(flipX.height, 1);
    assert.deepEqual([...flipX.data], [0, 0, 255, 255, 255, 0, 0, 255]);

    // Orientation 6 (90 CW): 2x1 becomes 1x2 -> top=(0,0)=Red, bottom=(1,0)=Blue
    const rot90 = orientBitmap(bmp, 2, 1, 6);
    assert.equal(rot90.width, 1);
    assert.equal(rot90.height, 2);
    assert.deepEqual([...rot90.data], [255, 0, 0, 255, 0, 0, 255, 255]);

    // Orientation 8 (270 CW): 2x1 becomes 1x2 -> top=(1,0)=Blue, bottom=(0,0)=Red
    const rot270 = orientBitmap(bmp, 2, 1, 8);
    assert.equal(rot270.width, 1);
    assert.equal(rot270.height, 2);
    assert.deepEqual([...rot270.data], [0, 0, 255, 255, 255, 0, 0, 255]);

    // Reject oversized buffer
    const big = Buffer.alloc(10);
    Object.defineProperty(big, 'length', { value: MAX_INPUT_BYTES + 1 });
    assert.deepEqual(encodeMemoryPhoto(big), { ok: false, reason: 'too_big' });
    assert.deepEqual(thumbnailDataUrl(Buffer.alloc(0)), { ok: false, reason: 'empty' });
  });

  it('stores paired .md + image in photo-memory/ with deduplication, search, and nativeImage encoding', async () => {
    const dir = makeTmp();
    try {
      const fm = new FileMemory({ dir: path.join(dir, 'memories') }).ensure();
      const pixelPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

      // Mock nativeImage to verify EXIF orientation + resize + JPEG encode path
      let encodedCalled = false;
      const mockNativeImage = {
        createFromBuffer(buf) {
          return {
            _w: 3200,
            _h: 1600,
            isEmpty: () => false,
            getSize() { return { width: this._w, height: this._h }; },
            toBitmap() { return Buffer.alloc(this._w * this._h * 4, 128); },
            resize({ width, height }) {
              return { ...this, _w: width, _h: height };
            },
            toJPEG() {
              encodedCalled = true;
              return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
            },
          };
        },
        createFromBitmap(data, { width, height }) {
          return {
            _w: width,
            _h: height,
            isEmpty: () => false,
            getSize() { return { width: this._w, height: this._h }; },
            resize({ width: rw, height: rh }) { return { ...this, _w: rw, _h: rh }; },
            toJPEG() {
              encodedCalled = true;
              return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
            },
          };
        },
      };

      const vm = createVisualMemoryService({ userDataDir: dir, fileMemory: fm, nativeImage: mockNativeImage });
      const s1 = vm.savePhoto({ image: pixelPng, title: 'Mountain Trip!', story: 'Naran valley view', people: ['Alfaaz'], tags: ['travel'] });
      const s2 = vm.savePhoto({ image: pixelPng, title: 'Mountain Trip!', story: 'Second shot', people: ['Ali'], tags: ['travel'] });
      assert.equal(s1.ok, true);
      assert.equal(s2.ok, true);
      assert.equal(encodedCalled, true);
      assert.notEqual(s1.photo.rel, s2.photo.rel);
      assert.match(s2.photo.rel, /-2\.md$/);
      assert.match(dateFromName(path.basename(s1.photo.rel)), /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(fs.existsSync(path.join(fm.dir, 'photo-memory', s1.photo.fileName)));
      assert.ok(noteImageName(fs.readFileSync(s1.photo.path, 'utf8')).endsWith('.jpg'));
      assert.match(fm.readIndex(), /photo-memory/);

      const found = vm.listPhotos({ person: 'Alfaaz' });
      assert.equal(found.photos.length, 1);
      assert.equal(found.photos[0].body, 'Naran valley view');

      const opened = await vm.openPhoto({ id: s1.photo.id });
      assert.equal(opened.ok, true);
      assert.match(opened.dataUrl, /^data:image\/jpeg;base64,/);

      assert.equal(vm.updatePhoto({ id: s1.photo.id, body: 'Updated valley memory' }).photo.body, 'Updated valley memory');
      assert.equal(vm.forgetPhoto({ id: s1.photo.id }).ok, true);
      assert.equal(vm.listPhotos().photos.length, 1);
      assert.equal(fs.existsSync(s1.photo.path), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('blocks file-memory writes/edits/renames on image files while allowing .md photo stories', async () => {
    const dir = makeTmp();
    try {
      const fm = new FileMemory({ dir: path.join(dir, 'memories') }).ensure();

      const createImg = await fm.command({ command: 'create', path: '/memories/photo-memory/hack.jpg', file_text: 'not-an-image' });
      assert.equal(createImg.ok, false);
      assert.match(createImg.text, /pictures in memory are saved by ARIAL itself/i);

      const writePng = await fm.command({ command: 'str_replace', path: '/memories/photo-memory/pic.png', old_str: 'a', new_str: 'b' });
      assert.equal(writePng.ok, false);
      assert.match(writePng.text, /remember_photo/i);

      assert.throws(() => {
        fm._rename({ old_path: '/memories/note.md', new_path: '/memories/photo-memory/note.webp' });
      }, MemoryError);

      // Writing the .md story note is allowed cleanly
      const createMd = await fm.command({ command: 'create', path: '/memories/photo-memory/2026-04-10-note.md', file_text: 'Story text' });
      assert.equal(createMd.ok, true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
