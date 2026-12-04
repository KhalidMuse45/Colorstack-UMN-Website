/**
 * Signatures for the Chapter Notes Functions, all on Web Crypto
 * (`crypto.subtle`), so they run unchanged in Pages Functions and in Node:
 *   - confirmation tokens for the /newsletter confirmed opt-in
 *     (functions/api/newsletter/subscribe.ts issues, confirm.ts checks);
 *   - Svix signature checks for the Resend webhook
 *     (functions/api/resend/webhook.ts).
 *
 * Pure functions: no env, no fetch, no logging, no imports. The clock is a
 * parameter so tests can move it.
 *
 * Not a route. Pages only routes a file under functions/ that exports an
 * onRequest* handler, and this module exports none. Keep it that way.
 */

/** How long a confirmation link works. */
export const TOKEN_TTL_SECONDS = 48 * 60 * 60;

/** How far a webhook timestamp may be from now before it counts as a replay. */
export const SVIX_TOLERANCE_SECONDS = 5 * 60;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Compares every byte whatever the first difference, so the time taken says nothing about where it was. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/** Standard or URL-safe base64, padded or not. Null when it is not base64 at all. */
function fromBase64(value: string): Uint8Array<ArrayBuffer> | null {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) return null;
  try {
    const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const toBase64Url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmacSha256(key: Uint8Array<ArrayBuffer>, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message)));
}

/**
 * A confirmation token for `email`: base64url(`email|expiresAt`) "."
 * base64url(HMAC-SHA256 of that payload). `expiresAt` is unix seconds,
 * TOKEN_TTL_SECONDS after `now`.
 */
export async function signToken(secret: string, email: string, now = nowSeconds()): Promise<string> {
  const payload = `${email}|${now + TOKEN_TTL_SECONDS}`;
  const mac = await hmacSha256(encoder.encode(secret), payload);
  return `${toBase64Url(encoder.encode(payload))}.${toBase64Url(mac)}`;
}

/**
 * The email a token was issued for, or null when the token is malformed,
 * signed with another secret, altered, or expired.
 */
export async function verifyToken(secret: string, token: string, now = nowSeconds()): Promise<string | null> {
  if (!secret || typeof token !== 'string' || token.length > 1000) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const payloadBytes = fromBase64(parts[0]);
  const mac = fromBase64(parts[1]);
  if (!payloadBytes || !mac) return null;

  const payload = decoder.decode(payloadBytes);
  const expected = await hmacSha256(encoder.encode(secret), payload);
  if (!timingSafeEqual(mac, expected)) return null;

  const cut = payload.lastIndexOf('|');
  if (cut < 1) return null;
  const email = payload.slice(0, cut);
  const expiresAt = Number(payload.slice(cut + 1));
  if (!Number.isInteger(expiresAt) || now > expiresAt) return null;
  return email;
}

/** The three Svix headers, exactly as received (null when absent). */
export type SvixHeaders = { id: string | null; timestamp: string | null; signature: string | null };

/**
 * Why a webhook was accepted or refused:
 *   valid       a v1 signature matches and the timestamp is fresh
 *   missing     a header is absent or malformed
 *   stale       timestamp more than SVIX_TOLERANCE_SECONDS from now
 *   invalid     no v1 signature matches
 *   bad-secret  the configured secret is not `whsec_<base64>` (a setup problem, not the sender's)
 */
export type SvixResult = 'valid' | 'missing' | 'stale' | 'invalid' | 'bad-secret';

/**
 * Svix (Resend webhook) signature check. The signed content is
 * `${id}.${timestamp}.${rawBody}`, HMAC-SHA256 keyed with the base64 part
 * of the secret after `whsec_`. The signature header is a space-separated
 * list of `v1,<base64>` entries; any one matching is enough. Pass the body
 * exactly as received, before any JSON parsing.
 */
export async function verifySvix(secret: string, headers: SvixHeaders, rawBody: string, now = nowSeconds()): Promise<SvixResult> {
  const key = fromBase64(secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret);
  if (!key || key.length === 0) return 'bad-secret';

  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || id.length > 200 || !/^\d{1,12}$/.test(timestamp)) return 'missing';
  if (Math.abs(now - Number(timestamp)) > SVIX_TOLERANCE_SECONDS) return 'stale';

  const expected = await hmacSha256(key, `${id}.${timestamp}.${rawBody}`);
  let matched = false;
  for (const entry of signature.split(' ')) {
    const comma = entry.indexOf(',');
    if (comma < 0 || entry.slice(0, comma) !== 'v1') continue;
    const candidate = fromBase64(entry.slice(comma + 1));
    // No early exit: every entry is checked, match or not.
    if (candidate && timingSafeEqual(candidate, expected)) matched = true;
  }
  return matched ? 'valid' : 'invalid';
}
