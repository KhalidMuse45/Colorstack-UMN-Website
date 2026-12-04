/**
 * Shared helpers for the Pages Functions that write to Airtable:
 * functions/api/apply.ts (intern and board applications, intern base),
 * functions/api/join.ts (signups, mirrored into the Mailing List base), and
 * the Chapter Notes Functions, functions/api/newsletter/confirm.ts and
 * functions/api/resend/webhook.ts (the Signups Newsletter column). Which
 * base is for what: see `airtableDefaults` in content/apply.ts.
 *
 * Logs carry a label, the HTTP status and Airtable's error code only, never
 * a response body: Airtable's messages can quote the submitted values.
 *
 * Not a route. Pages only routes a file under functions/ that exports an
 * onRequest* handler, and this module exports none. Keep it that way.
 *
 * Privacy boundary: the tracking scrubbers here are the server-side half of
 * web/lib/tracking.ts. The client scrubbers are a convenience, not a
 * boundary, so every value is checked again before it is stored anywhere.
 */

import { airtableDefaults, applyFields, trackingColumns } from '../../content/apply';

export type AirtableEnv = {
  /** Personal access token; one token with access to both bases. */
  AIRTABLE_API_KEY?: string;
  /** The intern applications base (apply.ts). The join form does not use it. */
  AIRTABLE_BASE_ID?: string;
};

/** The optional overrides for the Mailing List base and its Signups table. */
export type SignupsEnv = AirtableEnv & { AIRTABLE_JOIN_BASE_ID?: string; AIRTABLE_JOIN_TABLE?: string };

/**
 * The Mailing List base's Signups table and its Email and Newsletter
 * columns, resolved the same way as join.ts. Never the intern base.
 */
export function signupsTable(env: SignupsEnv) {
  const column = (name: string, fallback: string) => applyFields.find((f) => f.name === name)?.airtable ?? fallback;
  return {
    base: env.AIRTABLE_JOIN_BASE_ID || airtableDefaults.joinBase,
    table: env.AIRTABLE_JOIN_TABLE || airtableDefaults.joinTable,
    emailColumn: column('email', 'Email'),
    newsletterColumn: column('newsletter', 'Newsletter'),
  };
}

/** One Airtable row. Checkbox columns take booleans, everything else strings. */
export type AirtableFields = Record<string, string | boolean>;

/** Share tags: short, plain, no URLs. Mirrors lib/tracking.ts. */
const TAG = /^[a-z0-9._-]{1,60}$/;
/** Visit ids are UUIDs. */
const VISIT_ID = /^[0-9a-f-]{8,64}$/i;
/** ISO-8601 timestamps. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T[\d:.Z+-]{1,32}$/;

/** A trimmed string capped at `max` characters, or '' for anything that is not a string. */
export const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export function tag(value: unknown): string {
  const t = text(value, 60).toLowerCase();
  return TAG.test(t) ? t : '';
}

/** Hostname only. A modified client that sends a full URL gets the hostname or nothing. */
export function hostname(value: unknown): string {
  const t = text(value, 300);
  if (!t) return '';
  try {
    const u = new URL(t.includes('://') ? t : `http://${t}`);
    if (!/^[a-z0-9.-]+$/i.test(u.hostname)) return '';
    return u.hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** First-touch attribution as the client sends it (lib/tracking.ts). Every key optional. */
export type Tracking = {
  ref?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrer?: string;
  visitId?: string;
  firstSeenAt?: string;
};

/**
 * Scrub a client-sent tracking payload. Keeps only values that pass the
 * allowlists and drops the rest; undefined when nothing survives. Running it
 * on an already scrubbed object returns the same object.
 */
export function sanitizeTracking(raw: unknown): Tracking | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Record<string, unknown>;
  const out: Tracking = {};
  const ref = tag(t.ref);
  if (ref) out.ref = ref;
  const utmSource = tag(t.utmSource);
  if (utmSource) out.utmSource = utmSource;
  const utmMedium = tag(t.utmMedium);
  if (utmMedium) out.utmMedium = utmMedium;
  const utmCampaign = tag(t.utmCampaign);
  if (utmCampaign) out.utmCampaign = utmCampaign;
  const referrer = hostname(t.referrer);
  if (referrer) out.referrer = referrer;
  const visitId = text(t.visitId, 64).toLowerCase();
  if (VISIT_ID.test(visitId)) out.visitId = visitId;
  const firstSeenAt = text(t.firstSeenAt, 40);
  if (ISO_DATE.test(firstSeenAt)) out.firstSeenAt = firstSeenAt;
  return Object.keys(out).length ? out : undefined;
}

/**
 * Airtable columns for a scrubbed tracking payload, named by
 * `trackingColumns` in content/apply.ts. A column set to '' there is skipped.
 */
export function trackingFields(tracking: Tracking | undefined): Record<string, string> {
  const record: Record<string, string> = {};
  if (!tracking) return record;
  // Source is the share tag, or utm_source when there is no tag.
  const source = tracking.ref || tracking.utmSource;
  if (source && trackingColumns.source) record[trackingColumns.source] = source;
  if (tracking.utmMedium && trackingColumns.utmMedium) record[trackingColumns.utmMedium] = tracking.utmMedium;
  if (tracking.utmCampaign && trackingColumns.utmCampaign) record[trackingColumns.utmCampaign] = tracking.utmCampaign;
  if (tracking.referrer && trackingColumns.referrer) record[trackingColumns.referrer] = tracking.referrer;
  if (tracking.visitId && trackingColumns.visitId) record[trackingColumns.visitId] = tracking.visitId;
  if (tracking.firstSeenAt && trackingColumns.firstSeenAt) record[trackingColumns.firstSeenAt] = tracking.firstSeenAt;
  return record;
}

/**
 * Airtable's error code (`INVALID_VALUE_FOR_COLUMN`, `UNKNOWN_FIELD_NAME`,
 * ...) from an error response, or ''. Only the code: the message can quote
 * the submitted value, an email included, so it never reaches the logs.
 */
async function errorType(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    const type = typeof body.error === 'string' ? body.error : (body.error as { type?: unknown } | undefined)?.type;
    return typeof type === 'string' && /^[A-Z_]{1,64}$/.test(type) ? type : '';
  } catch {
    return '';
  }
}

const tableUrl = (base: string | undefined, table: string) => `https://api.airtable.com/v0/${base}/${encodeURIComponent(table)}`;

async function send(env: AirtableEnv, base: string | undefined, table: string, method: 'POST' | 'PATCH', body: unknown) {
  const res = await fetch(tableUrl(base, table), {
    method,
    headers: {
      authorization: `Bearer ${env.AIRTABLE_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error('Airtable write failed', res.status, await errorType(res));
    throw new Error(`airtable:${res.status}`);
  }
}

/** Create one row in the intern applications base (AIRTABLE_BASE_ID). Throws (after logging) when Airtable refuses it. */
export function createRow(env: AirtableEnv, table: string, fields: AirtableFields) {
  return send(env, env.AIRTABLE_BASE_ID, table, 'POST', { fields, typecast: false });
}

/**
 * Create one row in `base`, or update the row whose `mergeOn` columns match.
 * The base is explicit so the join form can never fall back to the intern
 * base. Throws (after logging) when Airtable refuses it, including when more
 * than one row matches.
 */
export function upsertRow(env: AirtableEnv, base: string, table: string, fields: AirtableFields, mergeOn: string[]) {
  return send(env, base, table, 'PATCH', {
    performUpsert: { fieldsToMergeOn: mergeOn },
    records: [{ fields }],
    typecast: false,
  });
}

/** A string literal for an Airtable formula: single-quoted, backslashes and quotes escaped. */
export const formulaString = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/**
 * Set `fields` on the existing rows of `base` / `table` whose `emailColumn`
 * matches `email`, ignoring case (at most 10 rows). Never creates a row:
 * with no match it does nothing. Returns how many rows it updated. Throws
 * (after logging the status) when Airtable refuses the lookup or the write.
 * The Resend webhook and the newsletter confirm link use it, so test
 * contacts and newsletter-only subscribers never create Signups rows.
 */
export async function updateRowsByEmail(
  env: AirtableEnv,
  base: string,
  table: string,
  emailColumn: string,
  email: string,
  fields: AirtableFields,
): Promise<number> {
  const query = new URLSearchParams({
    filterByFormula: `LOWER({${emailColumn.replace(/[{}]/g, '')}})=${formulaString(email.trim().toLowerCase())}`,
    maxRecords: '10',
    'fields[]': emailColumn,
  });
  const res = await fetch(`${tableUrl(base, table)}?${query}`, {
    headers: { authorization: `Bearer ${env.AIRTABLE_API_KEY}` },
  });
  if (!res.ok) {
    console.error('Airtable lookup failed', res.status, await errorType(res));
    throw new Error(`airtable:${res.status}`);
  }
  const { records } = (await res.json()) as { records?: { id?: unknown }[] };
  const ids = (records ?? []).map((r) => r.id).filter((id): id is string => typeof id === 'string');
  if (!ids.length) return 0;
  await send(env, base, table, 'PATCH', { records: ids.map((id) => ({ id, fields })), typecast: false });
  return ids.length;
}
