/**
 * Cloudflare Pages Function for Resend's webhook: POST /api/resend/webhook.
 *
 * Resend is the source of truth for who gets Chapter Notes. This endpoint
 * copies its changes back so KV and Airtable stop going stale when someone
 * unsubscribes (or is deleted) in Resend. Two event types trigger it:
 *   contact.updated   payload value: newsletter = !data.unsubscribed
 *   contact.deleted   payload value: newsletter = false
 * Every other event type is acknowledged and ignored. In the Resend
 * dashboard, subscribe the endpoint to those two events only.
 *
 * Svix does not guarantee delivery order, so an older event can arrive after
 * a newer one. The payload value is therefore only a fallback: before
 * writing, the contact's current state is read back from Resend
 * (GET /contacts/{email}): newsletter = the contact exists and is not
 * unsubscribed, and a 404 means false. Without RESEND_API_KEY, or when that
 * read fails, the payload value is used and a label is logged.
 *
 * Answers:
 *   503  RESEND_WEBHOOK_SECRET is missing or not a `whsec_` secret
 *   401  a Svix header is missing, the timestamp is more than 5 minutes
 *        off, or no signature matches (functions/_lib/token.ts verifySvix)
 *   400  signed, but the body is not JSON
 *   200  { ok: true } for everything else, including a repeat delivery: the
 *        first delivery of each svix-id stores `whk:<svix-id>` in KV for a
 *        day, and repeats stop there.
 *
 * The re-read and the write-backs run in waitUntil, after the answer:
 *   - KV: `signup:<email>` gets the new `newsletter` value, every other
 *     field kept, only if the record exists and the value changed;
 *   - Airtable: the Signups table's Newsletter column, only on rows that
 *     already exist (updateRowsByEmail). Never creates a row, so test
 *     contacts and newsletter-only people stay out of Signups.
 *
 * Privacy: the one Function that reads request headers, and it reads exactly
 * svix-id, svix-timestamp and svix-signature, nothing else (no IP, no user
 * agent, no referer). The body is read as text before any parsing, because
 * the signature covers the exact bytes. Logs a label and a status, never the
 * address or a body.
 */

import { signupsTable, text, updateRowsByEmail, type SignupsEnv } from '../../_lib/airtable';
import { getContact, setSignupNewsletter, type KV } from '../../_lib/resend';
import { verifySvix } from '../../_lib/token';

type Env = SignupsEnv & {
  RESEND_WEBHOOK_SECRET?: string;
  /** Used to re-read the contact's current state before writing. */
  RESEND_API_KEY?: string;
  JOIN_SUBMISSIONS?: KV;
};
type Context = {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
};

const DEDUPE_SECONDS = 24 * 60 * 60;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The Chapter Notes value an event's payload implies, or null for an event this endpoint ignores. */
function newsletterFrom(type: unknown, data: Record<string, unknown>): boolean | null {
  if (type === 'contact.updated') return typeof data.unsubscribed === 'boolean' ? !data.unsubscribed : null;
  if (type === 'contact.deleted') return false;
  return null;
}

/**
 * The contact's Chapter Notes state right now, read from Resend, so a late,
 * out-of-order event cannot write an old value. Falls back to the event's
 * payload value (and logs a label) without a key or when the read fails.
 */
async function currentNewsletter(env: Env, email: string, fromEvent: boolean): Promise<boolean> {
  if (!env.RESEND_API_KEY) {
    console.error('Resend webhook re-read skipped', 'no-key');
    return fromEvent;
  }
  const found = await getContact(env, email);
  if (found.ok) return !found.data.unsubscribed;
  if (found.status === 404) return false;
  console.error('Resend webhook re-read failed', found.status);
  return fromEvent;
}

async function updateKv(kv: KV, email: string, newsletter: boolean) {
  try {
    await setSignupNewsletter(kv, email, newsletter);
  } catch {
    console.error('Resend webhook KV update failed');
  }
}

async function updateAirtable(env: Env, email: string, newsletter: boolean) {
  const { base, table, emailColumn, newsletterColumn } = signupsTable(env);
  try {
    await updateRowsByEmail(env, base, table, emailColumn, email, { [newsletterColumn]: newsletter });
  } catch (err) {
    console.error('Resend webhook Airtable update failed', err instanceof Error ? err.message : 'error');
  }
}

/** Re-reads the contact once, then writes the result to KV and Airtable side by side. */
async function writeBack(env: Env, email: string, fromEvent: boolean) {
  const kv = env.JOIN_SUBMISSIONS;
  if (!kv && !env.AIRTABLE_API_KEY) return;
  const newsletter = await currentNewsletter(env, email, fromEvent);
  await Promise.all([
    kv ? updateKv(kv, email, newsletter) : undefined,
    env.AIRTABLE_API_KEY ? updateAirtable(env, email, newsletter) : undefined,
  ]);
}

export async function onRequestPost({ request, env, waitUntil }: Context) {
  const secret = env.RESEND_WEBHOOK_SECRET;
  if (!secret) return json({ ok: false, error: 'Webhook is not set up yet.' }, 503);

  // The only headers any Function reads.
  const svix = {
    id: request.headers.get('svix-id'),
    timestamp: request.headers.get('svix-timestamp'),
    signature: request.headers.get('svix-signature'),
  };
  const rawBody = await request.text();

  const check = await verifySvix(secret, svix, rawBody);
  if (check === 'bad-secret') {
    console.error('Resend webhook secret malformed');
    return json({ ok: false, error: 'Webhook is not set up yet.' }, 503);
  }
  if (check !== 'valid') {
    console.error('Resend webhook rejected', check);
    return json({ ok: false }, 401);
  }

  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ ok: false }, 400);
  }
  const { type, data } = (event && typeof event === 'object' ? event : {}) as { type?: unknown; data?: unknown };
  const contact = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;

  // Ignored types answer before touching KV, so they cost no writes.
  const newsletter = newsletterFrom(type, contact);
  const email = text(contact.email, 200).toLowerCase();
  if (newsletter === null || !email.includes('@')) return json({ ok: true });

  const kv = env.JOIN_SUBMISSIONS;
  if (kv) {
    const key = `whk:${svix.id}`;
    if (await kv.get(key)) return json({ ok: true });
    await kv.put(key, '1', { expirationTtl: DEDUPE_SECONDS });
  }
  waitUntil(writeBack(env, email, newsletter));
  return json({ ok: true });
}
