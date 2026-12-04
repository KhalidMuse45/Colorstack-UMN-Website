/**
 * Resend helpers for the Pages Functions: contacts, segment membership, and
 * single emails. Used by functions/api/join.ts (signup notification and
 * contact sync) and functions/api/newsletter/*.ts (confirmed opt-in).
 *
 * Resend is the source of truth for who gets Chapter Notes: a contact that is
 * in the Chapter Notes segment (RESEND_SEGMENT_ID) and not unsubscribed. The
 * Resend webhook (functions/api/resend/webhook.ts) copies changes back to KV
 * and Airtable.
 *
 * API (resend.com/docs, checked 2026-12-04): contacts are global, one per
 * email, in zero or more segments. Audiences are deprecated; this file uses
 * none. Duplicate-create behavior is not documented, so a sync reads the
 * contact first and creates it only on a 404. The create body names the
 * segment, but Resend may ignore that field, so every create is followed by
 * an explicit segment add (already a member counts as success).
 *
 * Privacy: these helpers never log and never return response bodies to the
 * caller beyond the few contact fields they need. Callers log a short label
 * and the HTTP status, never an address or a body (Resend errors can echo
 * the email).
 *
 * Not a route. Pages only routes a file under functions/ that exports an
 * onRequest* handler, and this module exports none. Keep it that way.
 */

export type ResendEnv = { RESEND_API_KEY?: string };

/** Chapter Notes sender on the verified sending domain. NEWSLETTER_FROM overrides it. */
export const NEWSLETTER_FROM_DEFAULT = 'ColorStack UMN <notes@mail.colorstackumn.org>';
/** Replies go to the chapter inbox. */
export const NEWSLETTER_REPLY_TO = 'colorstk@umn.edu';

/** The slice of the JOIN_SUBMISSIONS KV binding these Functions use. */
export type KV = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
};

const API = 'https://api.resend.com';
const USER_AGENT = 'colorstackumn-newsletter/1.0';
/** Resend rate-limits per team; a 429 is retried this many times, after a short wait. */
const RETRIES_ON_429 = 2;

/** Status 0 means the request never got an HTTP answer (network error). */
export type ResendResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Seconds from a Retry-After response header, capped so a waitUntil task stays short. */
function retryDelayMs(res: Response): number {
  const seconds = Number(res.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3) * 1000 : 1000;
}

/** One Resend API call. Never throws: failures come back as `{ ok: false, status }`. */
async function call<T>(env: ResendEnv, method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<ResendResult<T>> {
  if (!env.RESEND_API_KEY) return { ok: false, status: 0 };
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          'user-agent': USER_AGENT,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      return { ok: false, status: 0 };
    }
    if (res.status === 429 && attempt < RETRIES_ON_429) {
      await res.body?.cancel();
      await wait(retryDelayMs(res));
      continue;
    }
    if (!res.ok) {
      // Read only to spot "already exists / already a member", which comes back
      // as 409. Kept off the logs and away from callers: it can echo the address.
      const detail = await res.text().catch(() => '');
      const already = res.status === 409 || ((res.status === 400 || res.status === 422) && /already/i.test(detail));
      return { ok: false, status: already ? 409 : res.status };
    }
    const data = (await res.json().catch(() => ({}))) as T;
    return { ok: true, status: res.status, data };
  }
}

const contactPath = (email: string) => `/contacts/${encodeURIComponent(email)}`;

/** The contact fields this site uses. */
export type Contact = { id: string; email: string; firstName: string; unsubscribed: boolean };

type ContactBody = { id?: unknown; email?: unknown; first_name?: unknown; unsubscribed?: unknown };

/** The contact for `email`; status 404 when Resend has none. */
export async function getContact(env: ResendEnv, email: string): Promise<ResendResult<Contact>> {
  const res = await call<ContactBody>(env, 'GET', contactPath(email));
  if (!res.ok) return res;
  const c = res.data;
  return {
    ok: true,
    status: res.status,
    data: {
      id: typeof c.id === 'string' ? c.id : '',
      email: typeof c.email === 'string' ? c.email : email,
      firstName: typeof c.first_name === 'string' ? c.first_name : '',
      // Only an explicit false counts as subscribed.
      unsubscribed: c.unsubscribed !== false,
    },
  };
}

export type NewContact = { email: string; firstName?: string; unsubscribed: boolean; segmentId?: string };

/**
 * Creates a contact. Status 409 when it already exists. The body names
 * `segmentId` when given, but Resend may ignore that field: callers follow a
 * create with addToSegment (syncContact does).
 */
export function createContact(env: ResendEnv, contact: NewContact) {
  return call<{ id?: string }>(env, 'POST', '/contacts', {
    email: contact.email,
    ...(contact.firstName ? { first_name: contact.firstName } : {}),
    unsubscribed: contact.unsubscribed,
    ...(contact.segmentId ? { segments: [{ id: contact.segmentId }] } : {}),
  });
}

export type ContactChanges = { firstName?: string; lastName?: string; unsubscribed?: boolean };

/** Changes only the fields given. */
export function updateContact(env: ResendEnv, email: string, changes: ContactChanges) {
  return call<{ id?: string }>(env, 'PATCH', contactPath(email), {
    ...(changes.firstName !== undefined ? { first_name: changes.firstName } : {}),
    ...(changes.lastName !== undefined ? { last_name: changes.lastName } : {}),
    ...(changes.unsubscribed !== undefined ? { unsubscribed: changes.unsubscribed } : {}),
  });
}

/** Adds the contact to a segment. Already being a member counts as success. */
export async function addToSegment(env: ResendEnv, email: string, segmentId: string): Promise<ResendResult<unknown>> {
  const res = await call<unknown>(env, 'POST', `${contactPath(email)}/segments/${encodeURIComponent(segmentId)}`);
  return !res.ok && res.status === 409 ? { ok: true, status: 409, data: {} } : res;
}

export type Email = { from: string; to: string[]; subject: string; text: string; html?: string; replyTo?: string };

/** Sends one email through POST /emails. Broadcast-only tags such as the unsubscribe URL do not work here. */
export function sendEmail(env: ResendEnv, email: Email) {
  return call<{ id?: string }>(env, 'POST', '/emails', {
    from: email.from,
    to: email.to,
    subject: email.subject,
    text: email.text,
    ...(email.html ? { html: email.html } : {}),
    ...(email.replyTo ? { reply_to: email.replyTo } : {}),
  });
}

export type SyncInput = {
  email: string;
  /** Used only when the contact has no first name yet. */
  firstName?: string;
  /** What this caller wants: true to receive Chapter Notes. */
  subscribed: boolean;
  /** The Chapter Notes segment. Skipped when unset. */
  segmentId?: string;
};

export type SyncOptions = {
  /**
   * Only the confirmed opt-in (functions/api/newsletter/confirm.ts) sets this.
   * With it, `subscribed: true` turns an existing unsubscribed contact back on.
   * Without it, an existing contact's unsubscribed flag is never touched.
   */
  allowResubscribe?: boolean;
};

/** `step` names the call that failed, for a log label. */
export type SyncResult =
  | { ok: true; created: boolean; resubscribed: boolean }
  | { ok: false; step: 'get' | 'create' | 'update' | 'segment'; status: number };

/**
 * Makes sure `email` is a Resend contact, in the segment, without ever
 * undoing a choice the person made in Resend.
 *   - No contact yet: create it with `unsubscribed: !subscribed`, then add it
 *     to the segment explicitly (already a member is fine).
 *   - Existing contact: fill `first_name` only if it is empty; add it to the
 *     segment (already a member is fine). Its unsubscribed flag changes only
 *     when `allowResubscribe` and `subscribed` are both true and it is
 *     currently unsubscribed. A signup (join.ts) can therefore never
 *     resubscribe someone who unsubscribed, nor unsubscribe someone who is
 *     subscribed.
 */
export async function syncContact(env: ResendEnv, input: SyncInput, options: SyncOptions = {}): Promise<SyncResult> {
  const firstName = input.firstName?.trim().slice(0, 100) || undefined;
  let found = await getContact(env, input.email);

  if (!found.ok && found.status === 404) {
    const created = await createContact(env, {
      email: input.email,
      firstName,
      unsubscribed: !input.subscribed,
      segmentId: input.segmentId,
    });
    if (created.ok) {
      // Always add explicitly: the create body's `segments` may be ignored, and
      // a contact outside the segment never gets a broadcast.
      if (input.segmentId) {
        const added = await addToSegment(env, input.email, input.segmentId);
        if (!added.ok) return { ok: false, step: 'segment', status: added.status };
      }
      return { ok: true, created: true, resubscribed: false };
    }
    if (created.status !== 409) return { ok: false, step: 'create', status: created.status };
    // Created by a parallel request in the meantime: treat it as existing.
    found = await getContact(env, input.email);
  }
  if (!found.ok) return { ok: false, step: 'get', status: found.status };

  const contact = found.data;
  const changes: ContactChanges = {};
  if (!contact.firstName && firstName) changes.firstName = firstName;
  const resubscribe = !!options.allowResubscribe && input.subscribed && contact.unsubscribed;
  if (resubscribe) changes.unsubscribed = false;

  if (Object.keys(changes).length) {
    const updated = await updateContact(env, input.email, changes);
    if (!updated.ok) return { ok: false, step: 'update', status: updated.status };
  }
  if (input.segmentId) {
    const added = await addToSegment(env, input.email, input.segmentId);
    if (!added.ok) return { ok: false, step: 'segment', status: added.status };
  }
  return { ok: true, created: false, resubscribed: resubscribe };
}

/**
 * Copies a Chapter Notes choice into an existing KV signup
 * (`signup:<email>`), keeping every other field. Never creates a record:
 * newsletter-only subscribers live in Resend, not in KV. Writes only when
 * the value changes. Throws on a record that is not valid JSON.
 */
export async function setSignupNewsletter(kv: KV, email: string, newsletter: boolean): Promise<'missing' | 'unchanged' | 'updated'> {
  const key = `signup:${email}`;
  const raw = await kv.get(key);
  if (!raw) return 'missing';
  const record = JSON.parse(raw) as unknown;
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('kv:record');
  if ((record as { newsletter?: unknown }).newsletter === newsletter) return 'unchanged';
  await kv.put(key, JSON.stringify({ ...record, newsletter }));
  return 'updated';
}
