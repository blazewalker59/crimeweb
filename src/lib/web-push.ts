/**
 * Web Push from a Worker, with nothing but WebCrypto (ADR-0008).
 *
 * - VAPID (RFC 8292): an ES256 JWT naming us to the push service.
 * - Payload encryption (RFC 8291, `aes128gcm` from RFC 8188): ECDH with the
 *   browser's key, HKDF with its auth secret, AES-128-GCM.
 *
 * The npm `web-push` package needs Node's crypto and http; this is the same
 * protocol in ~150 lines that run in workerd, browsers and Node alike.
 */

const enc = new TextEncoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Array<Uint8Array>): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hmac(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/** HKDF-SHA-256 with a single output block (≤ 32 bytes), as RFC 8291 uses it. */
async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
) {
  const prk = await hmac(salt, ikm);
  return (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, length);
}

export interface VapidKeys {
  /** base64url, 65-byte uncompressed P-256 point. Shared with browsers. */
  publicKey: string;
  /** base64url, the 32-byte private scalar. A Worker secret. */
  privateKey: string;
  /** mailto: or https: contact for the push service operator. */
  subject: string;
}

/** A fresh VAPID key pair (for `scripts/vapid-keys.ts`). */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { publicKey: b64urlEncode(raw), privateKey: jwk.d! };
}

function vapidJwk(keys: VapidKeys): JsonWebKey {
  const pub = b64urlDecode(keys.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID public key must be 65 bytes");
  return {
    kty: "EC",
    crv: "P-256",
    d: keys.privateKey,
    x: b64urlEncode(pub.slice(1, 33)),
    y: b64urlEncode(pub.slice(33, 65)),
    ext: true,
  };
}

/** The `Authorization` header for one push service origin. */
export async function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  now: Date,
): Promise<string> {
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(
    enc.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        // Push services reject an expiry more than 24h out; 12h is customary.
        exp: Math.floor(now.getTime() / 1000) + 12 * 3600,
        sub: keys.subject,
      }),
    ),
  );
  const key = await crypto.subtle.importKey(
    "jwk",
    vapidJwk(keys),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  // WebCrypto's ECDSA signature is already IEEE P1363 (r‖s), which is JWS.
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      enc.encode(`${header}.${claims}`),
    ),
  );
  return `vapid t=${header}.${claims}.${b64urlEncode(sig)}, k=${keys.publicKey}`;
}

export interface Subscription {
  endpoint: string;
  /** base64url browser public key (65 bytes). */
  p256dh: string;
  /** base64url auth secret (16 bytes). */
  auth: string;
}

/** Encrypt one push message body (RFC 8291 / RFC 8188 aes128gcm, one record). */
export async function encryptPayload(
  sub: Pick<Subscription, "p256dh" | "auth">,
  plaintext: string,
  /** Injected in tests so a vector can be reproduced. */
  ephemeral?: { pair: CryptoKeyPair; salt: Uint8Array<ArrayBuffer> },
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64urlDecode(sub.p256dh);
  const authSecret = b64urlDecode(sub.auth);
  const pair =
    ephemeral?.pair ??
    ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const uaKey = await crypto.subtle.importKey(
    "raw",
    uaPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, pair.privateKey, 256),
  );

  const ikm = await hkdf(
    authSecret,
    ecdhSecret,
    concat(enc.encode("WebPush: info\0"), uaPublic, asPublic),
    32,
  );
  const salt = ephemeral?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  // One record: the payload, then the 0x02 "last record" delimiter.
  const record = concat(enc.encode(plaintext), new Uint8Array([2]));
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, record),
  );

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

/** Push services accept 4,096 bytes; leave room for the header and tag. */
export const MAX_PAYLOAD_BYTES = 3_000;

/**
 * The push services browsers actually use. A subscription's endpoint is a
 * URL the Worker will POST to, so anything else is refused at registration.
 */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
  "push.apple.com",
];

export function isPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "") return false;
  return PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
}

export type PushResult =
  | { ok: true }
  /** The subscription is gone (404/410): delete it. */
  | { ok: false; gone: true; status: number }
  | { ok: false; gone: false; status: number; error: string };

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** Send one encrypted message to one subscription. */
export async function sendPush(
  sub: Subscription,
  payload: unknown,
  keys: VapidKeys,
  opts: {
    now: Date;
    ttlSeconds?: number;
    urgency?: "low" | "normal" | "high";
    topic?: string;
    fetcher?: Fetcher;
  },
): Promise<PushResult> {
  const body = JSON.stringify(payload);
  if (enc.encode(body).length > MAX_PAYLOAD_BYTES) throw new Error("push payload too large");
  const encrypted = await encryptPayload(sub, body);
  const headers: Record<string, string> = {
    Authorization: await vapidAuthorization(sub.endpoint, keys, opts.now),
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
    TTL: String(opts.ttlSeconds ?? 86_400),
    Urgency: opts.urgency ?? "normal",
  };
  // A topic replaces an undelivered message with the same topic.
  if (opts.topic) headers.Topic = opts.topic.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  const res = await (opts.fetcher ?? fetch)(sub.endpoint, {
    method: "POST",
    headers,
    body: encrypted,
  });
  if (res.status >= 200 && res.status < 300) return { ok: true };
  if (res.status === 404 || res.status === 410)
    return { ok: false, gone: true, status: res.status };
  return {
    ok: false,
    gone: false,
    status: res.status,
    error: (await res.text().catch(() => "")).slice(0, 200),
  };
}
