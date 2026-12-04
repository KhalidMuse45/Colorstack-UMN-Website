/**
 * Cloudflare Pages Function behind the join form: POST /api/join.
 *
 * One endpoint for every membership signup: /join-form and the Join tab on
 * /apply. Accepts UMN X.500 addresses only (x500@umn.edu) and stores each
 * signup in the `JOIN_SUBMISSIONS` KV namespace, one key per email
 * (`signup:<email>`). KV is the record of truth. A repeat submission for an
 * address already stored answers ok without overwriting the original signup,
 * sending another notification, or writing to Airtable. The namespace is
 * bound in wrangler.toml; without the binding the endpoint answers 503 and
 * the form shows its fallback message.
 *
 * Two request shapes, normalized into one record:
 *   - the merged form (components/apply/useApplySubmit.ts):
 *     { form: 'join', fields: { name, email, year, major, pronouns,
 *       interests: 'A, B', linkedin, why, newsletter: 'on' | '' },
 *       joinedFrom: 'Join page' | 'Apply page', tracking?, company }
 *   - the original /join-form, which cached pages may still send:
 *     { name, email, year, major, interests: string[], newsletter: boolean, company }
 * Field rules (options, caps, Airtable columns) come from `applyFields` in
 * content/apply.ts.
 *
 * After the KV write, best-effort side effects in waitUntil that never block
 * or fail the stored signup:
 *   - when RESEND_API_KEY is set, two Resend calls run side by side
 *     (Promise.allSettled), each logging a short label and status on failure:
 *       - the board notification email (SIGNUP_NOTIFY_TO / SIGNUP_NOTIFY_FROM
 *         override the defaults; set SIGNUP_NOTIFY_FROM to an address on the
 *         verified mail.colorstackumn.org domain);
 *       - the Chapter Notes contact sync (syncContact in _lib/resend.ts): a
 *         new contact is created unsubscribed unless the box was ticked, with
 *         the first word of the name, in the RESEND_SEGMENT_ID segment (no
 *         segment when unset). An existing contact only gets a missing first
 *         name filled and the segment added: a signup never changes anyone's
 *         subscription in Resend, either way. Resend is the source of truth
 *         for who gets Chapter Notes; functions/api/resend/webhook.ts copies
 *         unsubscribes back into `newsletter` here and in Airtable. Opting in
 *         later goes through /newsletter (functions/api/newsletter/*.ts);
 *   - when AIRTABLE_API_KEY is set, a copy in the Mailing List base, table
 *     "Signups" (airtableDefaults.joinBase / joinTable in content/apply.ts;
 *     AIRTABLE_JOIN_BASE_ID / AIRTABLE_JOIN_TABLE override), upserted on
 *     Email. Never the intern base: that one is AIRTABLE_BASE_ID, apply.ts
 *     only. A failure is logged and the person still gets ok. Signups that
 *     missed Airtable can be copied over again with
 *     `node scripts/sync-signups.mjs` (dry run by default).
 *
 * Read the list with:
 *   npx wrangler kv key list --binding JOIN_SUBMISSIONS --remote --prefix signup:
 */

import { applyFields, joinColumns, joinedFromOptions, airtableDefaults, type JoinedFrom } from '../../content/apply';
import { sanitizeTracking, text, trackingFields, upsertRow, type AirtableEnv, type AirtableFields, type Tracking } from '../_lib/airtable';
import { sendEmail, syncContact } from '../_lib/resend';

type KV = { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> };
type Env = AirtableEnv & {
  JOIN_SUBMISSIONS?: KV;
  RESEND_API_KEY?: string;
  /** The Resend "Chapter Notes" segment new contacts join. Optional here. */
  RESEND_SEGMENT_ID?: string;
  SIGNUP_NOTIFY_TO?: string;
  SIGNUP_NOTIFY_FROM?: string;
  /** Overrides airtableDefaults.joinBase (the Mailing List base). */
  AIRTABLE_JOIN_BASE_ID?: string;
  /** Overrides airtableDefaults.joinTable (Signups). */
  AIRTABLE_JOIN_TABLE?: string;
};
type Context = {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
};

/** UMN X.500 addresses only, checked after lowercasing. */
const EMAIL = /^[^\s@]+@umn\.edu$/i;
const JOINED_FROM: readonly string[] = Object.values(joinedFromOptions);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * A field's rules from `applyFields`. The fallback cap (the original
 * endpoint's) keeps signups working even if a field is renamed there.
 */
const rules = (name: string, max: number) => {
  const f = applyFields.find((x) => x.name === name);
  return { max: f?.max ?? max, options: f?.options ?? [], airtable: f?.airtable };
};
const NAME = rules('name', 120);
const EMAIL_FIELD = rules('email', 200);
const YEAR = rules('year', 20);
const MAJOR = rules('major', 120);
const PRONOUNS = rules('pronouns', 60);
const INTERESTS = rules('interests', 200);
const LINKEDIN = rules('linkedin', 200);
const WHY = rules('why', 300);

/**
 * The KV record. The first seven keys are the original shape, which existing
 * readers rely on; the rest are optional and only present when given.
 */
type Signup = {
  name: string;
  email: string;
  year: string;
  major: string;
  interests: string[];
  newsletter: boolean;
  submittedAt: string;
  pronouns?: string;
  linkedin?: string;
  why?: string;
  joinedFrom?: JoinedFrom;
  tracking?: Tracking;
};

/** Configured options only, deduped, in the order sent. Accepts an array or a comma-separated string. */
function pickOptions(value: unknown, options: string[]): string[] {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const allowed = new Set(options);
  const picked = parts.filter((p): p is string => typeof p === 'string').map((p) => p.trim()).filter((p) => allowed.has(p));
  return [...new Set(picked)];
}

/** The board's "New join signup" email. Logs a label and the status on failure, never the response body. */
async function notifySignup(env: Env, record: Signup) {
  const res = await sendEmail(env, {
    from: env.SIGNUP_NOTIFY_FROM || 'Chapter Notes <onboarding@resend.dev>',
    to: [env.SIGNUP_NOTIFY_TO || 'colorstk@umn.edu'],
    subject: `New join signup: ${record.name}`,
    text: [
      `Name: ${record.name}`,
      `Email: ${record.email}`,
      `Year: ${record.year || '—'}`,
      `Major: ${record.major || '—'}`,
      `Interests: ${record.interests.length ? record.interests.join(', ') : '—'}`,
      `Newsletter: ${record.newsletter ? 'yes' : 'no'}`,
      ...(record.why ? [`Why: ${record.why}`] : []),
      ...(record.joinedFrom ? [`Joined from: ${record.joinedFrom}`] : []),
      `Submitted: ${record.submittedAt}`,
    ].join('\n'),
  });
  if (!res.ok) console.error('Signup notification failed', res.status);
}

/** The signup as a Resend contact. Never changes an existing contact's subscription (see syncContact). */
async function syncSignupContact(env: Env, record: Signup) {
  const res = await syncContact(env, {
    email: record.email,
    firstName: record.name.split(/\s+/)[0],
    subscribed: record.newsletter,
    segmentId: env.RESEND_SEGMENT_ID || undefined,
  });
  if (!res.ok) console.error('Signup contact sync failed', res.step, res.status);
}

/** Both Resend side effects, side by side; one failing never stops the other. */
async function resendSideEffects(env: Env, record: Signup) {
  if (!env.RESEND_API_KEY) return;
  const [notified, synced] = await Promise.allSettled([notifySignup(env, record), syncSignupContact(env, record)]);
  if (notified.status === 'rejected') console.error('Signup notification failed', 'error');
  if (synced.status === 'rejected') console.error('Signup contact sync failed', 'error');
}

/** The Airtable row for a signup. Column names come from content/apply.ts. */
function signupFields(record: Signup): AirtableFields {
  const values: Record<string, string | boolean | undefined> = {
    name: record.name,
    email: record.email,
    year: record.year,
    major: record.major,
    pronouns: record.pronouns,
    interests: record.interests.join(', '),
    linkedin: record.linkedin,
    why: record.why,
    newsletter: record.newsletter,
  };
  const fields: AirtableFields = {};
  for (const f of applyFields) {
    const value = values[f.name];
    if (f.airtable && value !== undefined && value !== '') fields[f.airtable] = value;
  }
  fields[joinColumns.signedUpAt] = record.submittedAt;
  if (record.joinedFrom) fields[joinColumns.joinedFrom] = record.joinedFrom;
  return { ...fields, ...trackingFields(record.tracking) };
}

async function mirrorToAirtable(env: Env, record: Signup) {
  const base = env.AIRTABLE_JOIN_BASE_ID ?? airtableDefaults.joinBase;
  const table = env.AIRTABLE_JOIN_TABLE ?? airtableDefaults.joinTable;
  const emailColumn = EMAIL_FIELD.airtable ?? 'Email';
  try {
    await upsertRow(env, base, table, signupFields(record), [emailColumn]);
  } catch (err) {
    console.error('Signup Airtable mirror failed', err instanceof Error ? err.message : err);
  }
}

export async function onRequestPost({ request, env, waitUntil }: Context) {
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid request.' }, 400);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ ok: false, error: 'Invalid request.' }, 400);

  // Honeypot: real people never see this field.
  if (text(data.company, 200)) return json({ ok: true });

  // The merged form nests its values under `fields`; the original form sends them flat.
  const nested = !!data.fields && typeof data.fields === 'object' && !Array.isArray(data.fields);
  const values = (nested ? data.fields : data) as Record<string, unknown>;

  const name = text(values.name, NAME.max);
  const email = text(values.email, EMAIL_FIELD.max).toLowerCase();
  if (!name || !EMAIL.test(email)) {
    return json({ ok: false, error: 'A name and valid UMN X.500 email address (x500@umn.edu) are required.' }, 422);
  }

  // Browsers may send textarea line breaks as CRLF; count each as one character, as the form does.
  const why = typeof values.why === 'string' ? values.why.replace(/\r\n/g, '\n').trim() : '';
  if (why.length > WHY.max) return json({ ok: false, error: `Keep it to ${WHY.max} characters.` }, 422);

  if (!env.JOIN_SUBMISSIONS) return json({ ok: false, error: 'Signups are not configured yet.' }, 503);

  const key = `signup:${email}`;
  if (await env.JOIN_SUBMISSIONS.get(key)) return json({ ok: true });

  const year = text(values.year, YEAR.max);
  // The original form sends a boolean and defaults to yes; the merged form sends 'on' or ''.
  const newsletter = nested ? values.newsletter === true || values.newsletter === 'on' : values.newsletter !== false;
  const joinedFrom = (JOINED_FROM.includes(data.joinedFrom as string) ? data.joinedFrom : joinedFromOptions.joinPage) as JoinedFrom;
  const pronouns = text(values.pronouns, PRONOUNS.max);
  const linkedin = text(values.linkedin, LINKEDIN.max);
  const tracking = sanitizeTracking(data.tracking);

  const record: Signup = {
    name,
    email,
    year: YEAR.options.includes(year) ? year : '',
    major: text(values.major, MAJOR.max),
    interests: pickOptions(values.interests, INTERESTS.options),
    newsletter,
    submittedAt: new Date().toISOString(),
    ...(pronouns ? { pronouns } : {}),
    ...(linkedin ? { linkedin } : {}),
    ...(why ? { why } : {}),
    joinedFrom,
    ...(tracking ? { tracking } : {}),
  };
  await env.JOIN_SUBMISSIONS.put(key, JSON.stringify(record));
  waitUntil(resendSideEffects(env, record));
  if (env.AIRTABLE_API_KEY) waitUntil(mirrorToAirtable(env, record));
  return json({ ok: true });
}
