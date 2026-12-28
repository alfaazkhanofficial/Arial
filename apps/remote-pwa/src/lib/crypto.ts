export interface PairedPcRecord {
  pcId: string;
  pcPublicKey: string;
  pcName: string;
  deviceId: string;
  devicePublicKey: string;
  relayUrl: string;
}

const DB_NAME = 'arial-remote-db';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readonly');
    const req = tx.objectStore('kv').get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSet(key: string, val: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbClearAll(): Promise<void> {
  const db = await openDb();
  await Promise.all(['kv', 'notes', 'outbox'].map((s) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(s, 'readwrite');
    tx.objectStore(s).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  })));
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str: string): Uint8Array {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256Base64Url(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return toBase64Url(new Uint8Array(digest));
}

export async function getOrCreateDeviceIdentity(): Promise<{ keyPair: CryptoKeyPair; publicKeySpki: string; deviceId: string }> {
  const existing = await idbGet<{ keyPair: CryptoKeyPair; publicKeySpki: string; deviceId: string }>('device_identity');
  if (existing?.keyPair && existing.publicKeySpki && existing.deviceId) return existing;
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
  const publicKeySpki = toBase64Url(spki);
  const deviceId = (await sha256Base64Url(publicKeySpki)).slice(0, 22);
  const record = { keyPair, publicKeySpki, deviceId };
  await idbSet('device_identity', record);
  return record;
}

export async function signWithDeviceKey(privateKey: CryptoKey, payload: string): Promise<string> {
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(payload));
  return toBase64Url(new Uint8Array(sig));
}

export async function computeHmacSha256(secretB64Url: string, message: string): Promise<string> {
  const secretBytes = fromBase64Url(secretB64Url);
  const rawKey = new Uint8Array(secretBytes.byteLength);
  rawKey.set(secretBytes);
  const key = await crypto.subtle.importKey('raw', rawKey.buffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return toBase64Url(new Uint8Array(mac));
}

export async function computeSixDigitSas(pubKeyHashA: string, pubKeyHashB: string): Promise<string> {
  const pair = [pubKeyHashA, pubKeyHashB].sort().join('|');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`arial-sas-v1:${pair}`)));
  return String(new DataView(digest.buffer).getUint32(0, false) % 1_000_000).padStart(6, '0');
}
