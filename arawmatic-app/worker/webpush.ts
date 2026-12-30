// Pure WebCrypto Web Push sender (RFC 8292 VAPID + RFC 8291 aes128gcm) for Cloudflare Workers.
import { fromBase64Url, toBase64Url } from "./security";

const encoder = new TextEncoder();
const DEFAULT_VAPID_SUBJECT = "https://arawmatic-app.digitalmavira.workers.dev";

function normalizeVapidSubject(raw: string | undefined): string {
  const candidate = (raw ?? "").trim();
  if (!candidate) return DEFAULT_VAPID_SUBJECT;
  if (candidate.startsWith("mailto:")) {
    const addr = candidate.slice("mailto:".length).trim();
    const at = addr.indexOf("@");
    if (at <= 0 || at === addr.length - 1) return DEFAULT_VAPID_SUBJECT;
    const domain = addr.slice(at + 1).toLowerCase();
    if (!domain.includes(".") || domain === "localhost" || domain.endsWith(".local")) {
      return DEFAULT_VAPID_SUBJECT;
    }
    return `mailto:${addr}`;
  }
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== "https:" ||
      !host.includes(".") ||
      host === "localhost" ||
      host.endsWith(".local")
    ) {
      return DEFAULT_VAPID_SUBJECT;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_VAPID_SUBJECT;
  }
}

export interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
  severity?: "danger" | "warn" | "ok" | "info";
  badgeCount?: number;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function hkdfExtract(salt: Uint8Array, ikm: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    "raw",
    salt.slice(),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const prk = await crypto.subtle.sign("HMAC", key, ikm.slice());
  return new Uint8Array(prk);
}

async function hkdfExpand(
  prk: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    "raw",
    prk.slice(),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const input = concatBytes(info, new Uint8Array([1]));
  const okm = new Uint8Array(await crypto.subtle.sign("HMAC", key, input));
  const out = new Uint8Array(new ArrayBuffer(length));
  out.set(okm.subarray(0, length));
  return out;
}

async function encryptPayloadAes128Gcm(
  payloadJson: string,
  userAgentPublicKeyB64: string,
  authSecretB64: string
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPubBytes = fromBase64Url(userAgentPublicKeyB64);
  const authSecret = fromBase64Url(authSecretB64);
  const plaintext = encoder.encode(payloadJson);

  const uaPubKey = await crypto.subtle.importKey(
    "raw",
    uaPubBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  const asKeyPair = (await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  )) as CryptoKeyPair;
  const asPubExport = (await crypto.subtle.exportKey(
    "raw",
    asKeyPair.publicKey
  )) as ArrayBuffer;
  const asPubBytes = new Uint8Array(asPubExport);
  const ecdhParams: SubtleCryptoDeriveKeyAlgorithm & { public: CryptoKey } = {
    name: "ECDH",
    public: uaPubKey,
  };
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(ecdhParams, asKeyPair.privateKey, 256)
  );

  // RFC 8291 Section 3.4: PRK_key = HMAC-SHA-256(auth_secret, ecdh_secret)
  const prkKey = await hkdfExtract(authSecret, sharedSecret);
  const keyInfo = concatBytes(
    encoder.encode("WebPush: info\0"),
    uaPubBytes,
    asPubBytes
  );
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // RFC 8188 content encryption
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);

  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfExpand(prk, encoder.encode("Content-Encoding: nonce\0"), 12);

  const contentKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // Add 0x02 delimiter byte for single final record (RFC 8188)
  const padded = concatBytes(plaintext, new Uint8Array([2]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, contentKey, padded)
  );

  // RFC 8188 header: salt(16) || rs(4) || idlen(1) || keyid(65)
  const rs = new Uint8Array(new ArrayBuffer(4));
  new DataView(rs.buffer).setUint32(0, 4096, false);
  const idlen = new Uint8Array([asPubBytes.length]);

  return concatBytes(salt, rs, idlen, asPubBytes, ciphertext);
}

async function buildVapidAuthHeader(
  endpoint: string,
  vapidPublicKeyB64: string,
  vapidPrivateKeyPkcs8B64: string,
  subject: string
): Promise<string> {
  const origin = new URL(endpoint).origin;
  const headerB64 = toBase64Url(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const claimsB64 = toBase64Url(
    encoder.encode(JSON.stringify({ aud: origin, exp, sub: subject }))
  );
  const unsigned = `${headerB64}.${claimsB64}`;

  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    fromBase64Url(vapidPrivateKeyPkcs8B64),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, encoder.encode(unsigned))
  );
  const jwt = `${unsigned}.${toBase64Url(sig)}`;
  return `vapid t=${jwt}, k=${vapidPublicKeyB64}`;
}

export interface WebPushSendResult {
  attempted: number;
  delivered: number;
  removedExpired: number;
  errors: string[];
}

export async function sendWebPushBroadcast(
  db: D1Database,
  vapidPublicKey: string | undefined,
  vapidPrivateKey: string | undefined,
  vapidSubject: string | undefined,
  payload: PushNotificationPayload
): Promise<WebPushSendResult> {
  const result: WebPushSendResult = {
    attempted: 0,
    delivered: 0,
    removedExpired: 0,
    errors: [],
  };

  const pubKey = vapidPublicKey?.trim();
  const privKey = vapidPrivateKey?.trim();
  if (!pubKey || !privKey) {
    result.errors.push("vapid_keys_not_configured");
    return result;
  }

  const rows = await db
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions")
    .all<PushSubscriptionRow>();

  const subs = rows.results ?? [];
  if (subs.length === 0) return result;

  const bodyJson = JSON.stringify(payload);
  const subject = normalizeVapidSubject(vapidSubject);

  await Promise.all(
    subs.map(async (sub) => {
      result.attempted += 1;
      try {
        const [encrypted, authorization] = await Promise.all([
          encryptPayloadAes128Gcm(bodyJson, sub.p256dh, sub.auth),
          buildVapidAuthHeader(sub.endpoint, pubKey, privKey, subject),
        ]);

        const resp = await fetch(sub.endpoint, {
          method: "POST",
          headers: {
            Authorization: authorization,
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: "86400",
            Urgency: "high",
          },
          body: encrypted,
        });

        if (resp.ok || resp.status === 201) {
          result.delivered += 1;
        } else if (resp.status === 404 || resp.status === 410) {
          result.removedExpired += 1;
          await db
            .prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
            .bind(sub.endpoint)
            .run();
        } else {
          const errText = (await resp.text().catch(() => "")).trim().slice(0, 160);
          result.errors.push(`push_status_${resp.status}${errText ? `:${errText}` : ""}`);
          let endpointHost = "unknown";
          try {
            endpointHost = new URL(sub.endpoint).host;
          } catch {
            // ignore invalid URL
          }
          console.error(
            JSON.stringify({
              event: "webpush_error",
              status: resp.status,
              endpointHost,
              detail: errText,
            })
          );
        }
      } catch (err) {
        result.errors.push(err instanceof Error ? err.message : String(err));
      }
    })
  );

  return result;
}
