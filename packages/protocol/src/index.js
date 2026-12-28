'use strict';

const crypto = require('crypto');
const schema = require('../schema/protocol.schema.json');

const PROTOCOL_VERSION = schema.version;
const MAX_FILE_BYTES = schema.maxFileBytes;
const MAX_CHUNK_BYTES = schema.maxChunkBytes;
const MAX_CONTROL_MESSAGE_BYTES = schema.maxControlMessageBytes;
const IDEMPOTENCY_WINDOW = schema.idempotencyWindow;
const MESSAGE_TYPES = Object.freeze(Object.keys(schema.messageTypes));
const SIGNALING_TYPES = Object.freeze([...schema.signalingTypes]);

function createEnvelope(type, payload = {}, opts = {}) {
  return {
    v: PROTOCOL_VERSION,
    id: opts.id || crypto.randomUUID(),
    type,
    ts: Number.isFinite(opts.ts) ? opts.ts : Date.now(),
    replyTo: opts.replyTo ?? null,
    payload: payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {},
  };
}

function validateEnvelope(raw) {
  let msg = raw;
  const maxAllowedBytes = 8 * 1024 * 1024;
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw, 'utf8') > maxAllowedBytes) {
      return { ok: false, code: 'too_large', message: 'Control message exceeds size limit.' };
    }
    try {
      msg = JSON.parse(raw);
    } catch {
      return { ok: false, code: 'invalid_json', message: 'Malformed JSON envelope.' };
    }
    if (
      !['chat.send', 'call.turn', 'call.audio'].includes(msg?.type) &&
      Buffer.byteLength(raw, 'utf8') > MAX_CONTROL_MESSAGE_BYTES
    ) {
      return { ok: false, code: 'too_large', message: 'Control message exceeds 64 KB limit.' };
    }
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return { ok: false, code: 'invalid_envelope', message: 'Envelope must be an object.' };
  }
  if (msg.v !== PROTOCOL_VERSION) {
    return {
      ok: false,
      code: 'version_mismatch',
      message: msg.v > PROTOCOL_VERSION ? 'Reload the remote' : 'Update ARIAL on your PC',
    };
  }
  if (typeof msg.id !== 'string' || msg.id.length < 1 || msg.id.length > 128) {
    return { ok: false, code: 'invalid_id', message: 'Invalid message id.' };
  }
  if (typeof msg.type !== 'string' || msg.type.length < 1) {
    return { ok: false, code: 'invalid_type', message: 'Missing message type.' };
  }
  if (!Number.isInteger(msg.ts) || msg.ts < 0) {
    return { ok: false, code: 'invalid_ts', message: 'Invalid timestamp.' };
  }
  if (msg.replyTo !== null && typeof msg.replyTo !== 'string') {
    return { ok: false, code: 'invalid_reply_to', message: 'replyTo must be string or null.' };
  }
  if (!msg.payload || typeof msg.payload !== 'object' || Array.isArray(msg.payload)) {
    return { ok: false, code: 'invalid_payload', message: 'payload must be an object.' };
  }
  const spec = schema.messageTypes[msg.type];
  if (!spec) {
    return { ok: false, code: 'unsupported', message: `Unsupported message type: ${msg.type}` };
  }
  for (const field of spec.required) {
    if (msg.payload[field] === undefined) {
      return { ok: false, code: 'invalid_payload', message: `Missing required payload field: ${field}` };
    }
  }
  if (msg.type === 'file.offer') {
    const size = Number(msg.payload.size);
    if (!Number.isFinite(size) || size < 0 || size > MAX_FILE_BYTES) {
      return { ok: false, code: 'file_too_large', message: 'Files can be up to 50 MB' };
    }
  }
  return { ok: true, value: msg };
}

class IdempotencyCache {
  constructor(limit = IDEMPOTENCY_WINDOW) {
    this.limit = limit;
    this.byDevice = new Map();
  }
  has(deviceId, messageId) {
    const entry = this.byDevice.get(deviceId);
    return entry ? entry.set.has(messageId) : false;
  }
  record(deviceId, messageId) {
    if (!deviceId || !messageId) return false;
    let entry = this.byDevice.get(deviceId);
    if (!entry) {
      entry = { set: new Set(), queue: [] };
      this.byDevice.set(deviceId, entry);
    }
    if (entry.set.has(messageId)) return false;
    entry.set.add(messageId);
    entry.queue.push(messageId);
    if (entry.queue.length > this.limit) {
      const evicted = entry.queue.shift();
      entry.set.delete(evicted);
    }
    return true;
  }
}

function encodeFileChunk(transferId, seq, bytes) {
  const idBuf = Buffer.from(String(transferId), 'utf8');
  if (idBuf.length === 0 || idBuf.length > 64) throw new Error('Invalid transferId length');
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const frame = Buffer.allocUnsafe(1 + idBuf.length + 4 + data.length);
  frame.writeUInt8(idBuf.length, 0);
  idBuf.copy(frame, 1);
  frame.writeUInt32BE(seq >>> 0, 1 + idBuf.length);
  data.copy(frame, 1 + idBuf.length + 4);
  return frame;
}

function decodeFileChunk(frameBuf) {
  const buf = Buffer.isBuffer(frameBuf) ? frameBuf : Buffer.from(frameBuf);
  if (buf.length < 6) throw new Error('Truncated file chunk frame');
  const idLen = buf.readUInt8(0);
  if (idLen < 1 || idLen > 64 || buf.length < 1 + idLen + 4) throw new Error('Invalid file chunk header');
  return {
    transferId: buf.toString('utf8', 1, 1 + idLen),
    seq: buf.readUInt32BE(1 + idLen),
    data: buf.subarray(1 + idLen + 4),
  };
}

module.exports = {
  PROTOCOL_VERSION,
  MAX_FILE_BYTES,
  MAX_CHUNK_BYTES,
  MAX_CONTROL_MESSAGE_BYTES,
  IDEMPOTENCY_WINDOW,
  MESSAGE_TYPES,
  SIGNALING_TYPES,
  createEnvelope,
  validateEnvelope,
  IdempotencyCache,
  encodeFileChunk,
  decodeFileChunk,
};
