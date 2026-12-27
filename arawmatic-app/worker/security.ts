// Timing-safe secret verification and HMAC-SHA-256 stateless tokens for Arawmatic Worker.

export interface WorkerRuntimeEnv extends Env {
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
}

const encoder = new TextEncoder();

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Constant-time string comparison by hashing both values with SHA-256 first
 * so differing input lengths never leak timing or throw RangeError.
 */
export async function timingSafeEqualString(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(new Uint8Array(hashA), new Uint8Array(hashB));
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

interface TokenClaims {
  scope: "client" | "demo";
  unitId: string;
  exp: number;
}

export async function signScopedToken(
  secret: string,
  scope: "client" | "demo",
  unitId: string,
  ttlSec: number
): Promise<string> {
  const claims: TokenClaims = {
    scope,
    unitId,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  const payload = toBase64Url(encoder.encode(JSON.stringify(claims)));
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifyScopedToken(
  secret: string,
  token: string | undefined | null,
  expectedScope: "client" | "demo"
): Promise<TokenClaims | null> {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sigB64] = parts;
  if (!payload || !sigB64) return null;

  try {
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(sigB64);
    const ok = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(payload));
    if (!ok) return null;
    const raw = new TextDecoder().decode(fromBase64Url(payload));
    const claims = JSON.parse(raw) as TokenClaims;
    if (claims.scope !== expectedScope) return null;
    if (typeof claims.exp !== "number" || claims.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function extractBearer(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}
