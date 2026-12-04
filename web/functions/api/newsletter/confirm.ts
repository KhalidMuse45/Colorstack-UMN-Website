/**
 * Cloudflare Pages Function behind the Chapter Notes confirm button:
 * POST /api/newsletter/confirm with JSON { t: "<token>" }.
 *
 * Step two of the confirmed opt-in. Step one is subscribe.ts, which emails a
 * link to /newsletter#confirm=<token>. Opening that link changes nothing: the
 * page (components/newsletter/ConfirmBanner.tsx) shows a "Yes, subscribe me"
 * button, and only pressing it calls this endpoint. Mail security scanners
 * that open every link in a message (Microsoft Safe Links, for one) never
 * press it, so they can't subscribe anyone. The token rides in the URL
 * fragment, which browsers never send to a server, so it stays out of
 * request logs and Referer headers; the page drops it from the address bar
 * as soon as it has read it. There is no GET handler on purpose.
 *
 * A valid, unexpired token subscribes its address in Resend, the source of
 * truth for who gets Chapter Notes: the contact is created, or set back to
 * subscribed if it had unsubscribed (the person just asked again, in
 * writing), and added to the RESEND_SEGMENT_ID segment.
 *
 * Answers (JSON):
 *   400  { ok: false, error: 'invalid' }  the body is not JSON, or the token
 *        is missing, altered or expired
 *   502  { ok: false, error: 'unavailable' }  Resend refused the subscription
 *   503  { ok: false, error: 'unavailable' }  RESEND_API_KEY,
 *        NEWSLETTER_SIGNING_SECRET or RESEND_SEGMENT_ID is missing
 *   200  { ok: true }  once Resend has it. Pressing again is harmless.
 *
 * Then, in waitUntil, without holding up the answer:
 *   - KV: an existing `signup:<email>` record gets `newsletter: true`, every
 *     other field kept. No record is created for newsletter-only people.
 *   - Airtable: rows that already exist in the Mailing List base's Signups
 *     table (resolved as join.ts does: airtableDefaults,
 *     AIRTABLE_JOIN_BASE_ID / AIRTABLE_JOIN_TABLE) get Newsletter = true,
 *     matched on Email ignoring case (updateRowsByEmail). Never creates a
 *     row: newsletter-only subscribers live in Resend only, as with KV and
 *     the Resend webhook.
 *
 * Privacy: reads no request headers, only the body. Logs a label and a
 * status, never the address.
 */

import { signupsTable, updateRowsByEmail, type SignupsEnv } from '../../_lib/airtable';
import { setSignupNewsletter, syncContact, type KV } from '../../_lib/resend';
import { verifyToken } from '../../_lib/token';

type Env = SignupsEnv & {
  RESEND_API_KEY?: string;
  RESEND_SEGMENT_ID?: string;
  NEWSLETTER_SIGNING_SECRET?: string;
  JOIN_SUBMISSIONS?: KV;
};
type Context = {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
};

/** The same rule subscribe.ts issued the token under. */
const EMAIL = /^[^\s@]+@umn\.edu$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function markSignup(kv: KV, email: string) {
  try {
    await setSignupNewsletter(kv, email, true);
  } catch {
    console.error('Newsletter confirm KV update failed');
  }
}

async function mirrorToAirtable(env: Env, email: string) {
  const { base, table, emailColumn, newsletterColumn } = signupsTable(env);
  try {
    await updateRowsByEmail(env, base, table, emailColumn, email, { [newsletterColumn]: true });
  } catch (err) {
    console.error('Newsletter confirm Airtable update failed', err instanceof Error ? err.message : 'error');
  }
}

/** Longer than any token token.ts issues; anything past this is not one. */
const MAX_TOKEN = 1024;

/** The token from a `{ t }` body, or '' when the body has none. Throws on bad JSON. */
async function readToken(request: Request): Promise<string> {
  const body: unknown = await request.json();
  if (!body || typeof body !== 'object') return '';
  const t = (body as { t?: unknown }).t;
  return typeof t === 'string' && t.length <= MAX_TOKEN ? t : '';
}

export async function onRequestPost({ request, env, waitUntil }: Context) {
  const secret = env.NEWSLETTER_SIGNING_SECRET;
  const segmentId = env.RESEND_SEGMENT_ID;
  if (!env.RESEND_API_KEY || !secret || !segmentId) {
    return json({ ok: false, error: 'unavailable' }, 503);
  }

  let token: string;
  try {
    token = await readToken(request);
  } catch {
    return json({ ok: false, error: 'invalid' }, 400);
  }

  const email = await verifyToken(secret, token);
  if (!email || !EMAIL.test(email)) return json({ ok: false, error: 'invalid' }, 400);

  const synced = await syncContact(env, { email, subscribed: true, segmentId }, { allowResubscribe: true });
  if (!synced.ok) {
    console.error('Newsletter confirm sync failed', synced.step, synced.status);
    return json({ ok: false, error: 'unavailable' }, 502);
  }

  if (env.JOIN_SUBMISSIONS) waitUntil(markSignup(env.JOIN_SUBMISSIONS, email));
  if (env.AIRTABLE_API_KEY) waitUntil(mirrorToAirtable(env, email));
  return json({ ok: true });
}
