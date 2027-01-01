'use strict';

/**
 * Zero-dependency Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID ES256) built on
 * standard WebCrypto (`crypto.subtle`) for Cloudflare Workers and Node 20+.
 */

const textEncoder = new TextEncoder();

export function base64UrlEncode(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(str) {
  const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function concatBytes(...arrays) {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, dataBytes);
  return new Uint8Array(sig);
}

async function hkdfExpand(prk, info, length) {
  const okm = await hmacSha256(prk, concatBytes(info, new Uint8Array([1])));
  return okm.subarray(0, length);
}

/**
 * Generates an RFC 8292 VAPID ES256 JWT and Authorization header.
 */
export async function buildVapidHeaders({
  endpoint,
  subject,
  publicKeyB64,
  privateKeyB64,
  ttlSeconds = 43200,
}) {
  const parsedUrl = new URL(endpoint);
  const audience = `${parsedUrl.protocol}//${parsedUrl.host}`;
  const exp = Math.floor(Date.now() / 1000) + Math.min(86400, Math.max(60, ttlSeconds));

  const cleanPublicKey = String(publicKeyB64 || '').trim();
  const cleanPrivateKey = String(privateKeyB64 || '').trim();
  const cleanSubject = String(subject || '').trim();
  const pubBytes = base64UrlDecode(cleanPublicKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 4) {
    throw new Error('Invalid VAPID_PUBLIC_KEY format (expected 65-byte uncompressed P-256 key)');
  }
  const x = base64UrlEncode(pubBytes.subarray(1, 33));
  const y = base64UrlEncode(pubBytes.subarray(33, 65));

  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x,
    y,
    d: cleanPrivateKey,
    ext: true,
  };
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const headerPart = base64UrlEncode(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadPart = base64UrlEncode(
    textEncoder.encode(
      JSON.stringify({
        aud: audience,
        exp,
        sub: cleanSubject || 'mailto:notifications@arial-remote.local',
      })
    )
  );
  const unsigned = `${headerPart}.${payloadPart}`;
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    textEncoder.encode(unsigned)
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(sigBuf))}`;
  return {
    Authorization: `vapid t=${jwt}, k=${cleanPublicKey}`,
  };
}

/**
 * Encrypts a UTF-8 Web Push payload according to RFC 8291 (aes128gcm).
 */
export async function encryptWebPushPayload({ payloadText, p256dhB64, authB64 }) {
  const uaPublicBytes = base64UrlDecode(p256dhB64);
  const authSecretBytes = base64UrlDecode(authB64);
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 4) {
    throw new Error('Invalid subscription p256dh key');
  }
  if (authSecretBytes.length !== 16) {
    throw new Error('Invalid subscription auth secret');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPublicKey }, asKeyPair.privateKey, 256)
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));

  // RFC 8291 Section 3.3 key derivation
  const prkKey = await hmacSha256(authSecretBytes, ecdhSecret);
  const keyInfo = concatBytes(textEncoder.encode('WebPush: info\0'), uaPublicBytes, asPublicBytes);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // RFC 8188 content encryption key & nonce
  const prk = await hmacSha256(salt, ikm);
  const cekBytes = await hkdfExpand(prk, textEncoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonceBytes = await hkdfExpand(prk, textEncoder.encode('Content-Encoding: nonce\0'), 12);

  const plaintext = concatBytes(textEncoder.encode(String(payloadText || '')), new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey('raw', cekBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonceBytes }, aesKey, plaintext)
  );

  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  const view = new DataView(header.buffer);
  view.setUint32(16, 4096, false);
  header[20] = 65;
  header.set(asPublicBytes, 21);

  return concatBytes(header, ciphertext);
}

/**
 * Encrypts and sends a single Web Push request.
 */
export async function sendWebPush({
  subscription,
  payload,
  vapidPublicKey,
  vapidPrivateKey,
  vapidSubject,
  ttlSeconds = 86400,
  urgency = 'normal',
  topic = '',
  fetchImpl = fetch,
}) {
  if (!subscription?.endpoint || !subscription?.p256dh || !subscription?.auth) {
    return { ok: false, status: 400, gone: false, error: 'invalid_subscription' };
  }
  if (!vapidPublicKey || !vapidPrivateKey) {
    return { ok: false, status: 500, gone: false, error: 'vapid_not_configured' };
  }

  const vapidHeaders = await buildVapidHeaders({
    endpoint: subscription.endpoint,
    subject: vapidSubject,
    publicKeyB64: vapidPublicKey,
    privateKeyB64: vapidPrivateKey,
    ttlSeconds: 43200,
  });

  const body = await encryptWebPushPayload({
    payloadText: JSON.stringify(payload),
    p256dhB64: subscription.p256dh,
    authB64: subscription.auth,
  });

  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Encoding': 'aes128gcm',
    TTL: String(Math.max(0, Number(ttlSeconds) || 86400)),
    Urgency: urgency === 'high' ? 'high' : 'normal',
    ...vapidHeaders,
  };
  if (topic) {
    headers.Topic = String(topic).replace(/[^A-Za-z0-9\-_]/g, '').slice(0, 32);
  }

  const resp = await fetchImpl(subscription.endpoint, {
    method: 'POST',
    headers,
    body,
  });

  const status = Number(resp?.status || 0);
  const gone = status === 404 || status === 410;
  return {
    ok: status >= 200 && status < 300,
    status,
    gone,
    error: status >= 200 && status < 300 ? '' : `push_http_${status}`,
  };
}
