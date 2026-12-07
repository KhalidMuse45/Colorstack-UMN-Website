/**
 * Cloudflare Pages Function behind the application forms: POST /api/apply.
 *
 * Takes the intern interest form (`form: 'intern'`) and the board form
 * (`form: 'board'`); any other form is a 400. Each answers 403 while its
 * switch is off: INTERN_OPEN (content/apply.ts) and BOARD_SUBMISSIONS_OPEN. Membership signups, including
 * the Join tab on /apply, post to /api/join instead (functions/api/join.ts).
 *
 * Validates the submission, scrubs every value again (the client scrubbers
 * are a convenience, not a boundary), and writes one row to Airtable through
 * the REST API. Never reads or stores request headers: no IP, no user agent,
 * no referer header. The only attribution stored is the sanitized payload
 * the client built from first-party storage. The scrubbers and the Airtable
 * write live in functions/_lib/airtable.ts, shared with join.ts.
 *
 * Secrets (set with `npx wrangler pages secret put`):
 *   AIRTABLE_API_KEY       Airtable personal access token, base read/write
 *   AIRTABLE_BASE_ID       the base id (appXXXXXXXXXXXXXX)
 *   AIRTABLE_TABLE_BOARD   optional, defaults to "Board Applications"
 *   AIRTABLE_TABLE_INTERN  optional, defaults to "Intern Applications"
 * The join form writes a different base (Mailing List), from join.ts.
 *
 * Without the key the endpoint answers 503 and the forms show their
 * fallback message instead of failing silently.
 */

import { INTERN_OPEN, boardFields, internFields, airtableDefaults, type ApplyField } from '../../content/apply';
import { createRow, sanitizeTracking, text, trackingFields, type AirtableEnv, type Tracking } from '../_lib/airtable';

type Env = AirtableEnv & {
  AIRTABLE_TABLE_BOARD?: string;
  AIRTABLE_TABLE_INTERN?: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Board applications are closed. Their table, "Board Applications", does not
 * exist yet: create it in the intern base (appUtrmTSt0NB5GLf), with the
 * columns from boardFields in content/apply.ts, before setting this to true.
 */
const BOARD_SUBMISSIONS_OPEN: boolean = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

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
    if (value && field.airtable) record[field.airtable] = value;
  }
  return { ...record, ...trackingFields(tracking) };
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

  const form = data.form === 'board' ? 'board' : data.form === 'intern' ? 'intern' : null;
  if (!form) return json({ ok: false, error: 'Unknown form.' }, 400);
  if (form === 'board' && !BOARD_SUBMISSIONS_OPEN) {
    return json({ ok: false, error: 'Board applications are closed right now.' }, 403);
  }
  // The same switch that swaps the Intern tab for the subscribe note, so a
  // cached page or a direct POST cannot add rows after applications close.
  if (form === 'intern' && !INTERN_OPEN) {
    return json({ ok: false, error: 'Intern applications are closed right now.' }, 403);
  }
  const fields = form === 'board' ? boardFields : internFields;
  const values = (data.fields ?? {}) as Record<string, unknown>;

  for (const field of fields) {
    if (!field.required) continue;
    const value = text(values[field.name], field.max);
    if (!value) return json({ ok: false, error: `Missing ${field.label}.` }, 422);
    if (field.type === 'email' && !EMAIL.test(value)) return json({ ok: false, error: 'A valid email is required.' }, 422);
    // A required option field must be one of its configured options, so a
    // modified client cannot write arbitrary text into those columns.
    if (field.options && !field.options.includes(value)) return json({ ok: false, error: `Invalid ${field.label}.` }, 422);
  }

  // Intern-only rules: three distinct choices, and the pitch inside its cap.
  if (form === 'intern') {
    const choices = new Set([
      text(values.choice1, 60),
      text(values.choice2, 60),
      text(values.choice3, 60),
    ]);
    if (choices.size !== 3) return json({ ok: false, error: 'Pick a different role for each choice.' }, 422);
    if (typeof values.pitch === 'string' && values.pitch.trim().length > 300) {
      return json({ ok: false, error: 'Keep the pitch to 300 characters.' }, 422);
    }
  }

  if (!env.AIRTABLE_API_KEY || !env.AIRTABLE_BASE_ID) {
    return json({ ok: false, error: 'Applications are not configured yet.' }, 503);
  }

  const record = buildRecord(fields, values, sanitizeTracking(data.tracking));

  // The pitch role has no column of its own; it leads the Pitch text.
  const pitchColumn = internFields.find((f) => f.name === 'pitch')?.airtable;
  if (form === 'intern' && pitchColumn && record[pitchColumn]) {
    record[pitchColumn] = `Pitching for: ${text(values.pitchRole, 60)}\n\n${record[pitchColumn]}`;
  }

  const table = form === 'board'
    ? (env.AIRTABLE_TABLE_BOARD ?? airtableDefaults.tableBoard)
    : (env.AIRTABLE_TABLE_INTERN ?? airtableDefaults.tableIntern);

  try {
    await createRow(env, table, record);
  } catch {
    return json({ ok: false, error: "We could not save your application. Please email us instead." }, 502);
  }
  return json({ ok: true });
}
