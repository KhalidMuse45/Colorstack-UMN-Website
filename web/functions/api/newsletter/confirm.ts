/**
 * Cloudflare Pages Function behind the Chapter Notes confirmation link:
 * GET /api/newsletter/confirm?t=<token>.
 *
 * Step two of the confirmed opt-in (step one is subscribe.ts, which emails
 * the link). A valid, unexpired token subscribes its address in Resend, the
 * source of truth for who gets Chapter Notes: the contact is created, or set
 * back to subscribed if it had unsubscribed (the person just asked again, in
 * writing), and added to the RESEND_SEGMENT_ID segment.
 *
 * Answers:
 *   503  RESEND_API_KEY, NEWSLETTER_SIGNING_SECRET or RESEND_SEGMENT_ID is missing
 *   303  to /newsletter?confirmed=0 when the token is missing, altered or
 *        expired, or when Resend refuses the subscription
 *   303  to /newsletter?confirmed=1 once Resend has it
 * Opening the link again is harmless: it lands on confirmed=1 again.
 *
 * Then, in waitUntil, without holding up the redirect:
 *   - KV: an existing `signup:<email>` record gets `newsletter: true`, every
 *     other field kept. No record is created for newsletter-only people.
 *   - Airtable: rows that already exist in the Mailing List base's Signups
 *     table (resolved as join.ts does: airtableDefaults,
 *     AIRTABLE_JOIN_BASE_ID / AIRTABLE_JOIN_TABLE) get Newsletter = true,
 *     matched on Email ignoring case (updateRowsByEmail). Never creates a
 *     row: newsletter-only subscribers live in Resend only, as with KV and
 *     the Resend webhook.
 *
 * Privacy: reads no request headers, only request.url. Logs a label and a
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

export async function onRequestGet({ request, env, waitUntil }: Context) {
  const secret = env.NEWSLETTER_SIGNING_SECRET;
  const segmentId = env.RESEND_SEGMENT_ID;
  if (!env.RESEND_API_KEY || !secret || !segmentId) {
    return json({ ok: false, error: 'Subscriptions are not set up yet.' }, 503);
  }

  const url = new URL(request.url);
  const done = (confirmed: boolean) => Response.redirect(`${url.origin}/newsletter?confirmed=${confirmed ? 1 : 0}`, 303);

  const email = await verifyToken(secret, url.searchParams.get('t') ?? '');
  if (!email || !EMAIL.test(email)) return done(false);

  const synced = await syncContact(env, { email, subscribed: true, segmentId }, { allowResubscribe: true });
  if (!synced.ok) {
    console.error('Newsletter confirm sync failed', synced.step, synced.status);
    return done(false);
  }

  if (env.JOIN_SUBMISSIONS) waitUntil(markSignup(env.JOIN_SUBMISSIONS, email));
  if (env.AIRTABLE_API_KEY) waitUntil(mirrorToAirtable(env, email));
  return done(true);
}
