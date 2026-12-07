// @vitest-environment node
// WebCrypto: jsdom's window has no SubtleCrypto, Node's does.
import { describe, expect, it } from "vitest";
import {
  b64urlDecode,
  b64urlEncode,
  encryptPayload,
  generateVapidKeys,
  isPushEndpoint,
  sendPush,
  vapidAuthorization,
} from "@/lib/web-push";

const enc = new TextEncoder();

/** A browser's side of a subscription: its ECDH pair and auth secret. */
async function browser() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { pair, p256dh: b64urlEncode(pub), auth: b64urlEncode(auth), pub, authBytes: auth };
}

async function hmac(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}
const cat = (...p: Array<Uint8Array>) => {
  const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of p) {
    o.set(x, i);
    i += x.length;
  }
  return o;
};
const hkdf = async (
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  n: number,
) => (await hmac(await hmac(salt, ikm), cat(info, new Uint8Array([1])))).slice(0, n);

/**
 * Decrypt as a browser would (RFC 8291 §3.4, RFC 8188 §2), written
 * independently of the module under test.
 */
async function decrypt(b: Awaited<ReturnType<typeof browser>>, body: Uint8Array) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const ciphertext = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey(
    "raw",
    asPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdh = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, b.pair.privateKey, 256),
  );
  const ikm = await hkdf(
    b.authBytes,
    ecdh,
    cat(enc.encode("WebPush: info\0"), b.pub, asPublic),
    32,
  );
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, ciphertext),
  );
  expect(plain.at(-1)).toBe(2); // last-record delimiter
  return { rs, idlen, text: new TextDecoder().decode(plain.slice(0, -1)) };
}

describe("web push encryption (RFC 8291)", () => {
  it("round-trips through an independent browser-side decryption", async () => {
    const b = await browser();
    const message = JSON.stringify({ title: "CrimeWeb", body: "A new chapter — ✓" });
    const body = await encryptPayload({ p256dh: b.p256dh, auth: b.auth }, message);
    const out = await decrypt(b, body);
    expect(out).toEqual({ rs: 4096, idlen: 65, text: message });
  });

  it("uses a fresh salt and key per message", async () => {
    const b = await browser();
    const one = await encryptPayload(b, "x");
    const two = await encryptPayload(b, "x");
    expect(b64urlEncode(one.slice(0, 16))).not.toBe(b64urlEncode(two.slice(0, 16)));
  });
});

describe("VAPID (RFC 8292)", () => {
  it("signs a JWT for the push service's origin that verifies with the public key", async () => {
    const keys = { ...(await generateVapidKeys()), subject: "mailto:ops@example.test" };
    const now = new Date("2026-12-06T12:00:00Z");
    const header = await vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, now);
    const [, token, k] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(k).toBe(keys.publicKey);
    const [h, c, s] = token.split(".");
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(c)))).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: Math.floor(now.getTime() / 1000) + 12 * 3600,
      sub: "mailto:ops@example.test",
    });
    const pub = await crypto.subtle.importKey(
      "raw",
      b64urlDecode(keys.publicKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pub,
      b64urlDecode(s),
      enc.encode(`${h}.${c}`),
    );
    expect(valid).toBe(true);
  });
});

describe("sendPush", () => {
  const keys = async () => ({ ...(await generateVapidKeys()), subject: "mailto:ops@example.test" });

  it("posts an encrypted body with the protocol headers", async () => {
    const b = await browser();
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const result = await sendPush(
      { endpoint: "https://fcm.googleapis.com/fcm/send/x", ...b },
      { title: "t" },
      await keys(),
      {
        now: new Date(),
        topic: "story:case_1!",
        fetcher: (url, init) => {
          calls.push({ url, init });
          return Promise.resolve(new Response(null, { status: 201 }));
        },
      },
    );
    expect(result).toEqual({ ok: true });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers.TTL).toBe("86400");
    expect(headers.Topic).toBe("storycase_1");
    expect(headers.Authorization).toMatch(/^vapid t=/);
    expect((await decrypt(b, calls[0].init.body as Uint8Array)).text).toBe('{"title":"t"}');
  });

  it("reports a gone subscription so it can be deleted", async () => {
    const b = await browser();
    const result = await sendPush(
      { endpoint: "https://fcm.googleapis.com/fcm/send/x", ...b },
      {},
      await keys(),
      { now: new Date(), fetcher: () => Promise.resolve(new Response(null, { status: 410 })) },
    );
    expect(result).toEqual({ ok: false, gone: true, status: 410 });
  });
});

describe("isPushEndpoint", () => {
  it.each([
    ["https://fcm.googleapis.com/fcm/send/abc", true],
    ["https://updates.push.services.mozilla.com/wpush/v2/abc", true],
    ["https://web.push.apple.com/QL", true],
    ["https://db5p.notify.windows.com/w/?token=x", true],
    ["http://fcm.googleapis.com/fcm/send/abc", false],
    ["https://fcm.googleapis.com:8443/x", false],
    ["https://evil.example/fcm.googleapis.com", false],
    ["https://fcm.googleapis.com.evil.example/x", false],
    ["https://169.254.169.254/latest", false],
    ["not a url", false],
  ])("%s → %s", (url, ok) => {
    expect(isPushEndpoint(url)).toBe(ok);
  });
});
