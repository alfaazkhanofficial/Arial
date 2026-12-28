export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const CHUNK_BYTES = 16 * 1024;

export async function prepareCameraPhoto(file: File): Promise<{ blob: Blob; name: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const maxEdge = 2048;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode photo'))), 'image/jpeg', 0.88);
  });
  return { blob, name: `photo-${Date.now()}.jpg`, mime: 'image/jpeg' };
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function encodeFileChunk(transferId: string, seq: number, chunk: Uint8Array): ArrayBuffer {
  const idBytes = new TextEncoder().encode(transferId);
  const out = new Uint8Array(1 + idBytes.length + 4 + chunk.byteLength);
  out[0] = idBytes.length;
  out.set(idBytes, 1);
  new DataView(out.buffer).setUint32(1 + idBytes.length, seq >>> 0, false);
  out.set(chunk, 1 + idBytes.length + 4);
  return out.buffer;
}

export async function sendFileInChunks(
  filesChannel: RTCDataChannel,
  transferId: string,
  buffer: ArrayBuffer,
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<void> {
  filesChannel.bufferedAmountLowThreshold = 64 * 1024;
  const bytes = new Uint8Array(buffer);
  let seq = 0;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    if (signal.aborted) throw new Error('Cancelled');
    while (filesChannel.bufferedAmount > 256 * 1024) {
      await new Promise<void>((resolve) => { filesChannel.onbufferedamountlow = () => resolve(); setTimeout(resolve, 50); });
    }
    const slice = bytes.subarray(offset, Math.min(bytes.length, offset + CHUNK_BYTES));
    filesChannel.send(encodeFileChunk(transferId, seq++, slice));
    onProgress(Math.min(100, Math.round(((offset + slice.length) / bytes.length) * 100)));
  }
}
