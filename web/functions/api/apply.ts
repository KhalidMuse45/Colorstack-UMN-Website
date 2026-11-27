/**
 * Cloudflare Pages Function behind the application forms: POST /api/apply.
 *
 * Validates the submission, scrubs every value again (the client scrubbers
 * are a convenience, not a boundary), and writes one row to Airtable through
 * the REST API. Never reads or stores request headers: no IP, no user agent,
 * no referer header. The only attribution stored is the sanitized payload
 * the client built from first-party storage.
 *
 * Secrets (set with `npx wrangler pages secret put`):
 *   AIRTABLE_API_KEY       Airtable personal access token, base read/write
 *   AIRTABLE_BASE_ID       the base id (appXXXXXXXXXXXXXX)
 *   AIRTABLE_TABLE_APPLY   optional, defaults to "Applications"
 *   AIRTABLE_TABLE_BOARD   optional, defaults to "Board Applications"
 *
 * Without the key the endpoint answers 503 and the forms show their
 * fallback message instead of failing silently.
 */

import { applyFields, boardFields, trackingColumns, airtableDefaults, type ApplyField } from '../../content/apply';

type Env = {
  AIRTABLE_API_KEY?: string;
  AIRTABLE_BASE_ID?: string;
  AIRTABLE_TABLE_APPLY?: string;
  AIRTABLE_TABLE_BOARD?: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Share tags: short, plain, no URLs. Mirrors lib/tracking.ts. */
const TAG = /^[a-z0-9._-]{1,60}$/;
/** Visit ids are UUIDs. */
const VISIT_ID = /^[0-9a-f-]{8,64}$/i;
/** ISO-8601 timestamps. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T[\d:.Z+-]{1,32}$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function tag(value: unknown): string {
  const t = text(value, 60).toLowerCase();
  return TAG.test(t) ? t : '';
}

/** Hostname only. A modified client that sends a full URL gets the hostname or nothing. */
function hostname(value: unknown): string {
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

type Tracking = {
  ref?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrer?: string;
  visitId?: string;
  firstSeenAt?: string;
};

/** Build the Airtable fields record from config + sanitized values. */
function buildRecord(fields: ApplyField[], values: Record<string, unknown>, tracking: Tracking | undefined): Record<string, string> {
  const record: Record<string, string> = {};
  for (const field of fields) {
    const raw = values[field.name];
    let value = Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === 'string').join(', ')
      : text(raw, field.max);
    // Chip and select values must come from the configured options, so a
    // modified client cannot stuff arbitrary text into those columns.
    if (value && field.options) {
      const allowed = new Set(field.options);
      value = value
        .split(', ')
        .filter((part) => allowed.has(part))
        .join(', ');
    }
    if (value) record[field.airtable] = value;
  }
  if (tracking) {
    const source = tag(tracking.ref) || tag(tracking.utmSource);
    if (source && trackingColumns.source) record[trackingColumns.source] = source;
    if (trackingColumns.utmMedium) {
      const medium = tag(tracking.utmMedium);
      if (medium) record[trackingColumns.utmMedium] = medium;
    }
    if (trackingColumns.utmCampaign) {
      const campaign = tag(tracking.utmCampaign);
      if (campaign) record[trackingColumns.utmCampaign] = campaign;
    }
    if (trackingColumns.referrer) {
      const referrer = hostname(tracking.referrer);
      if (referrer) record[trackingColumns.referrer] = referrer;
    }
    if (trackingColumns.visitId) {
      const visitId = text(tracking.visitId, 64).toLowerCase();
      if (VISIT_ID.test(visitId)) record[trackingColumns.visitId] = visitId;
    }
    if (trackingColumns.firstSeenAt) {
      const firstSeenAt = text(tracking.firstSeenAt, 40);
      if (ISO_DATE.test(firstSeenAt)) record[trackingColumns.firstSeenAt] = firstSeenAt;
    }
  }
  return record;
}

async function createRow(env: Env, table: string, record: Record<string, string>) {
  const res = await fetch(`https://api.airtable.com/v0/${env.AIRTABLE_BASE_ID}/${table}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.AIRTABLE_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ fields: record, typecast: false }),
  });
  if (!res.ok) {
    console.error('Airtable write failed', res.status, await res.text());
    throw new Error(`airtable:${res.status}`);
  }
}

export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid request.' }, 400);
  }

  // Honeypot: real people never see this field.
  if (typeof data.company === 'string' && data.company.trim()) return json({ ok: true });

  const form = data.form === 'board' ? 'board' : 'apply';
  const fields = form === 'board' ? boardFields : applyFields;
  const values = (data.fields ?? {}) as Record<string, unknown>;

  for (const field of fields) {
    if (!field.required) continue;
    const value = text(values[field.name], field.max);
    if (!value) return json({ ok: false, error: `Missing ${field.label}.` }, 422);
    if (field.type === 'email' && !EMAIL.test(value)) return json({ ok: false, error: 'A valid email is required.' }, 422);
  }

  if (!env.AIRTABLE_API_KEY || !env.AIRTABLE_BASE_ID) {
    return json({ ok: false, error: 'Applications are not configured yet.' }, 503);
  }

  const tracking = (data.tracking ?? undefined) as Tracking | undefined;
  const record = buildRecord(fields, values, tracking);
  const table = form === 'board' ? (env.AIRTABLE_TABLE_BOARD ?? airtableDefaults.tableBoard) : (env.AIRTABLE_TABLE_APPLY ?? airtableDefaults.tableApply);

  try {
    await createRow(env, table, record);
  } catch {
    return json({ ok: false, error: "We could not save your application. Please email us instead." }, 502);
  }
  return json({ ok: true });
}
