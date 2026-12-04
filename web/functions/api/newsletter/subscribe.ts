/**
 * Cloudflare Pages Function behind the /newsletter form:
 * POST /api/newsletter/subscribe with { email, company }.
 *
 * Step one of the Chapter Notes confirmed opt-in. It never subscribes anyone
 * by itself: it emails a signed link (functions/_lib/token.ts, valid 48
 * hours) to the address. The link opens /newsletter#confirm=<token>, which
 * asks first; the "Yes, subscribe me" button there posts the token to
 * functions/api/newsletter/confirm.ts, which subscribes the address. Opening
 * the link alone subscribes nobody. UMN addresses only.
 *
 * Answers:
 *   400  body is not a JSON object
 *   422  email is not x500@umn.edu. The rule is public and the browser
 *        enforces the same pattern, so saying so leaks nothing about the
 *        list, and nobody is told to watch an inbox that will get nothing.
 *   503  RESEND_API_KEY, NEWSLETTER_SIGNING_SECRET, RESEND_SEGMENT_ID or
 *        the JOIN_SUBMISSIONS KV binding is missing
 *   200  { ok: true } for everything else, whatever the state: already
 *        subscribed, unsubscribed, a confirmation sent in the last 10
 *        minutes (nothing sent), the daily cap reached (nothing sent), the
 *        honeypot `company` filled (nothing stored or sent), or the send
 *        failing. The answer never reveals whether an address is on the list.
 *
 * Rate limits, both in KV:
 *   - one confirmation email per address per 10 minutes: a key
 *     `confirm:<canonical email>` with a 600-second TTL. The canonical form
 *     drops any `+tag` from the local part, so plus-addressing cannot get
 *     around it. The email still goes to the address as typed.
 *   - at most DAILY_CAP confirmation emails a day in total: a counter
 *     `confirm-day:<UTC YYYY-MM-DD>` that expires after about 2 days. Over
 *     the cap nothing is sent and a label is logged.
 * The email itself goes out in waitUntil, so the answer does not wait on Resend.
 *
 * Privacy: reads no request headers, only the body and request.url (for the
 * link's origin). Logs a label and a status, never the address.
 */

import { text } from '../../_lib/airtable';
import { NEWSLETTER_FROM_DEFAULT, NEWSLETTER_REPLY_TO, sendEmail, type KV } from '../../_lib/resend';
import { signToken } from '../../_lib/token';

type Env = {
  RESEND_API_KEY?: string;
  RESEND_SEGMENT_ID?: string;
  NEWSLETTER_SIGNING_SECRET?: string;
  /** Overrides NEWSLETTER_FROM_DEFAULT. */
  NEWSLETTER_FROM?: string;
  JOIN_SUBMISSIONS?: KV;
};
type Context = {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
};

/** UMN X.500 addresses only, checked after trimming and lowercasing, as in join.ts. */
const EMAIL = /^[^\s@]+@umn\.edu$/;
const RATE_LIMIT_SECONDS = 600;
/**
 * Confirmation emails per UTC day, all addresses together. Resend's free plan
 * sends 100 emails a day; 50 here leaves the rest for the board's signup
 * notifications (join.ts), so a flood of subscribe requests cannot use them up.
 */
const DAILY_CAP = 50;
/** The daily counter outlives its day a little, then KV drops it. */
const DAILY_COUNTER_SECONDS = 2 * 24 * 60 * 60;

/**
 * The address for rate limiting only: lowercased, trimmed, and without a
 * `+tag` in the local part, so gold123+a@umn.edu and gold123+b@umn.edu share
 * one limit. Never used as a recipient.
 */
function canonicalEmail(email: string): string {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf('@');
  if (at < 0) return address;
  const local = address.slice(0, at);
  const base = local.split('+')[0];
  return `${base || local}${address.slice(at)}`;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function confirmationText(link: string) {
  return [
    'Hi,',
    '',
    'Someone, hopefully you, asked to get Chapter Notes at this address.',
    '',
    'Chapter Notes is the monthly newsletter from ColorStack UMN: event invites, internship deadlines, and wins from members. It is free and comes about once a month.',
    '',
    'To confirm, open this link and press "Yes, subscribe me":',
    link,
    '',
    'This link expires in 48 hours.',
    '',
    "Didn't ask for this? Ignore this email. You won't be subscribed, and you won't hear from us.",
    '',
    'ColorStack UMN',
  ].join('\n');
}

async function sendConfirmation(env: Env, email: string, link: string) {
  const res = await sendEmail(env, {
    from: env.NEWSLETTER_FROM || NEWSLETTER_FROM_DEFAULT,
    to: [email],
    subject: 'Confirm Chapter Notes',
    text: confirmationText(link),
    replyTo: NEWSLETTER_REPLY_TO,
  });
  if (!res.ok) console.error('Newsletter confirmation email failed', res.status);
}

export async function onRequestPost({ request, env, waitUntil }: Context) {
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid request.' }, 400);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ ok: false, error: 'Invalid request.' }, 400);
  const body = data as Record<string, unknown>;

  // Honeypot: real people never see this field.
  if (text(body.company, 200)) return json({ ok: true });

  const kv = env.JOIN_SUBMISSIONS;
  const secret = env.NEWSLETTER_SIGNING_SECRET;
  if (!env.RESEND_API_KEY || !secret || !env.RESEND_SEGMENT_ID || !kv) {
    return json({ ok: false, error: 'Subscriptions are not set up yet.' }, 503);
  }

  const email = text(body.email, 200).toLowerCase();
  if (!EMAIL.test(email)) return json({ ok: false, error: 'Use your UMN email address, like x500@umn.edu.' }, 422);

  const key = `confirm:${canonicalEmail(email)}`;
  if (await kv.get(key)) return json({ ok: true });

  // KV has no atomic increment, so parallel requests can each read the same
  // count and the cap can be passed by a few. An approximate cap is enough here.
  const dayKey = `confirm-day:${new Date().toISOString().slice(0, 10)}`;
  const sentToday = Number(await kv.get(dayKey)) || 0;
  if (sentToday >= DAILY_CAP) {
    console.error('Newsletter confirmation daily cap reached');
    return json({ ok: true });
  }
  await kv.put(key, '1', { expirationTtl: RATE_LIMIT_SECONDS });
  await kv.put(dayKey, String(sentToday + 1), { expirationTtl: DAILY_COUNTER_SECONDS });

  const token = await signToken(secret, email);
  // The token goes in the fragment: browsers never send it to a server (see confirm.ts).
  const link = `${new URL(request.url).origin}/newsletter#confirm=${encodeURIComponent(token)}`;
  waitUntil(sendConfirmation(env, email, link));
  return json({ ok: true });
}
