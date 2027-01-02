'use strict';

// ═══════════════════════════════════════════════════════════════
//  Photo Codec — EXIF Orientation normalization & JPEG resizing
// ═══════════════════════════════════════════════════════════════

const MAX_INPUT_BYTES = 40 * 1024 * 1024; // 41,943,040 bytes
const MEMORY_MAX_SIDE = 1600;
const MEMORY_QUALITY = 85;
const THUMB_SIDE = 360;
const THUMB_QUALITY = 78;

function isJpeg(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8;
}

function detectMimeFromBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.length >= 12 && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  return 'image/png';
}

function readTiffOrientation(buf, tiffStart, limit) {
  if (tiffStart + 8 > limit) return 1;
  const endian = buf.toString('latin1', tiffStart, tiffStart + 2);
  if (endian !== 'II' && endian !== 'MM') return 1;
  const le = endian === 'II';
  const readU16 = (off) => (le ? buf.readUInt16LE(off) : buf.readUInt16BE(off));
  const readU32 = (off) => (le ? buf.readUInt32LE(off) : buf.readUInt32BE(off));

  if (readU16(tiffStart + 2) !== 42) return 1;
  const ifdOff = tiffStart + readU32(tiffStart + 4);
  if (ifdOff + 2 > limit) return 1;
  const count = readU16(ifdOff);

  for (let i = 0; i < count; i += 1) {
    const entry = ifdOff + 2 + i * 12;
    if (entry + 12 > limit) return 1;
    const tag = readU16(entry);
    if (tag !== 274) continue; // Orientation tag (0x0112)
    const type = readU16(entry + 2);
    const val = type === 3 ? readU16(entry + 8) : 1;
    return val >= 1 && val <= 8 ? val : 1;
  }
  return 1;
}

function readExifOrientation(buf) {
  if (!isJpeg(buf)) return 1;
  let pos = 2;
  while (pos + 4 <= buf.length) {
    if (buf[pos] !== 0xff) return 1;
    const marker = buf[pos + 1];
    if (marker === 0xff) {
      pos += 1;
      continue;
    }
    // SOS (0xDA) or EOI (0xD9) — metadata ended
    if (marker === 0xda || marker === 0xd9) return 1;
    const segLen = buf.readUInt16BE(pos + 2);
    if (segLen < 2 || pos + 2 + segLen > buf.length) return 1;
    if (marker === 0xe1 && segLen >= 16 && buf.toString('latin1', pos + 4, pos + 10) === 'Exif\0\0') {
      return readTiffOrientation(buf, pos + 10, pos + 2 + segLen);
    }
    pos += 2 + segLen;
  }
  return 1;
}

function orientBitmap(bitmap, width, height, orientation) {
  const o = Number(orientation) || 1;
  if (o <= 1 || o > 8 || !Buffer.isBuffer(bitmap) || width <= 0 || height <= 0) {
    return { data: bitmap, width, height };
  }
  const swapAxes = o >= 5;
  const outW = swapAxes ? height : width;
  const outH = swapAxes ? width : height;
  const out = Buffer.alloc(outW * outH * 4);

  for (let dy = 0; dy < outH; dy += 1) {
    for (let dx = 0; dx < outW; dx += 1) {
      let sx;
      let sy;
      switch (o) {
        case 2: sx = width - 1 - dx; sy = dy; break;
        case 3: sx = width - 1 - dx; sy = height - 1 - dy; break;
        case 4: sx = dx; sy = height - 1 - dy; break;
        case 5: sx = dy; sy = dx; break;
        case 6: sx = dy; sy = height - 1 - dx; break;
        case 7: sx = width - 1 - dy; sy = height - 1 - dx; break;
        case 8: sx = width - 1 - dy; sy = dx; break;
        default: sx = dx; sy = dy; break;
      }
      const dstIdx = (dy * outW + dx) * 4;
      const srcIdx = (sy * width + sx) * 4;
      out[dstIdx] = bitmap[srcIdx];
      out[dstIdx + 1] = bitmap[srcIdx + 1];
      out[dstIdx + 2] = bitmap[srcIdx + 2];
      out[dstIdx + 3] = bitmap[srcIdx + 3];
    }
  }
  return { data: out, width: outW, height: outH };
}

function defaultNativeImage() {
  try {
    return require('electron').nativeImage || null;
  } catch {
    return null;
  }
}

function prepareNativeImage(buf, { nativeImage = defaultNativeImage(), maxSide = MEMORY_MAX_SIDE } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return { ok: false, reason: 'empty' };
  if (buf.length > MAX_INPUT_BYTES) return { ok: false, reason: 'too_big' };
  if (!nativeImage || typeof nativeImage.createFromBuffer !== 'function') {
    return { ok: false, reason: 'no_native_image' };
  }

  let img;
  try {
    img = nativeImage.createFromBuffer(buf);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (!img || img.isEmpty()) return { ok: false, reason: 'unreadable' };

  const orientation = readExifOrientation(buf);
  if (orientation > 1 && typeof img.toBitmap === 'function' && typeof nativeImage.createFromBitmap === 'function') {
    const rawSize = img.getSize();
    const bitmap = img.toBitmap();
    if (bitmap && bitmap.length === rawSize.width * rawSize.height * 4) {
      const fixed = orientBitmap(bitmap, rawSize.width, rawSize.height, orientation);
      img = nativeImage.createFromBitmap(fixed.data, { width: fixed.width, height: fixed.height });
    }
  }

  const size = img.getSize();
  if (!size || size.width <= 0 || size.height <= 0) {
    return { ok: false, reason: 'unreadable' };
  }

  const scale = Math.min(1, maxSide / Math.max(size.width, size.height));
  if (scale < 1 && typeof img.resize === 'function') {
    img = img.resize({
      width: Math.max(1, Math.round(size.width * scale)),
      height: Math.max(1, Math.round(size.height * scale)),
      quality: 'best',
    });
  }

  const finalSize = img.getSize();
  return { ok: true, image: img, width: finalSize.width, height: finalSize.height, orientation };
}

function encodeMemoryPhoto(buf, { nativeImage = defaultNativeImage(), maxSide = MEMORY_MAX_SIDE, quality = MEMORY_QUALITY } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return { ok: false, reason: 'empty' };
  if (buf.length > MAX_INPUT_BYTES) return { ok: false, reason: 'too_big' };

  const prep = prepareNativeImage(buf, { nativeImage, maxSide });
  if (!prep.ok) {
    if (prep.reason === 'no_native_image') {
      // Pure Node / headless fallback: keep raw validated bytes when Electron nativeImage is unavailable.
      return {
        ok: true,
        jpeg: buf,
        buffer: buf,
        mimeType: detectMimeFromBuffer(buf),
        width: 0,
        height: 0,
        fallbackRaw: true,
      };
    }
    return prep;
  }

  try {
    const jpeg = prep.image.toJPEG(quality);
    return {
      ok: true,
      jpeg,
      buffer: jpeg,
      mimeType: 'image/jpeg',
      width: prep.width,
      height: prep.height,
    };
  } catch {
    return { ok: false, reason: 'encode_failed' };
  }
}

function thumbnailDataUrl(buf, { nativeImage = defaultNativeImage(), side = THUMB_SIDE, quality = THUMB_QUALITY, mimeType } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return { ok: false, reason: 'empty' };
  if (buf.length > MAX_INPUT_BYTES) return { ok: false, reason: 'too_big' };

  const prep = prepareNativeImage(buf, { nativeImage, maxSide: side });
  if (!prep.ok) {
    if (prep.reason === 'no_native_image') {
      const mime = mimeType || detectMimeFromBuffer(buf);
      return {
        ok: true,
        dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
        width: 0,
        height: 0,
      };
    }
    return prep;
  }

  try {
    const jpeg = prep.image.toJPEG(quality);
    return {
      ok: true,
      dataUrl: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
      width: prep.width,
      height: prep.height,
    };
  } catch {
    return { ok: false, reason: 'encode_failed' };
  }
}

module.exports = {
  MAX_INPUT_BYTES,
  MEMORY_MAX_SIDE,
  MEMORY_QUALITY,
  THUMB_SIDE,
  THUMB_QUALITY,
  readExifOrientation,
  orientBitmap,
  encodeMemoryPhoto,
  thumbnailDataUrl,
  isJpeg,
  detectMimeFromBuffer,
};
