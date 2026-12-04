/**
 * Shared helpers for the Chapter Notes operator scripts in this folder:
 * airtable-to-kv.mjs, backfill.mjs, segments.mjs and broadcast.mjs.
 *
 * Rules every script here keeps:
 *   - Secrets come from web/.dev.vars only (never CLI arguments), and no value
 *     from it is ever printed.
 *   - Output is counts only: never a member's name or email, error text
 *     included (see `redact`).
 *   - Temp files that hold member data live in os.tmpdir() and are deleted in
 *     a `finally`.
 *   - KV is read and written with `--remote` against the live namespace, so
 *     these scripts need `wrangler login`.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** The web/ folder, whatever the current directory is. */
export const WEB_DIR = fileURLToPath(new URL('../..', import.meta.url));

/* KV namespace JOIN_SUBMISSIONS (wrangler.toml). It also holds track: keys, so always filter on the prefix. */
export const NAMESPACE_ID = 'cc5b1dcd046044b994581f44bec44ee7';
export const SIGNUP_PREFIX = 'signup:';

/* Mailing List base and Signups table. Mirrors airtableDefaults.joinBase / joinTable in content/apply.ts. */
export const JOIN_BASE = 'app3FyCuGtYPVRFE5';
export const JOIN_TABLE = 'tbl59icRiZet1b1CQ';

/*
 * Field rules mirroring applyFields in content/apply.ts and the caps in
 * functions/api/join.ts. A plain Node script cannot import that TypeScript,
 * so keep the two in step.
 */
export const YEARS = ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Grad'];
export const INTERESTS = ['Workshops', 'Leadership', 'Community', 'Professional Development'];
export const CAPS = { name: 120, email: 200, year: 20, major: 120, pronouns: 60, linkedin: 200, why: 300 };

/** Resend's per-recipient unsubscribe link. Broadcasts only. */
export const UNSUBSCRIBE_PLACEHOLDER = '{{{RESEND_UNSUBSCRIBE_URL}}}';

const KV_CHUNK = 100;
const UMN_EMAIL = /^[^\s@]+@umn\.edu$/i;
/** Loose shape check for any address (the event signups include non-UMN ones). */
export const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Keep emails out of anything a script prints, error text included. */
export const redact = (s) => String(s).replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '<redacted>');

/** Print a redacted message and exit 1. */
export function fail(message) {
  console.error(redact(message));
  process.exit(1);
}

export const isUmn = (email) => UMN_EMAIL.test(String(email ?? ''));

/**
 * A tiny argument parser. `spec.flags` are booleans (`--write`), and
 * `spec.options` take a value (`--issue 2026-12` or `--issue=2026-12`).
 * Unknown arguments print `usage` and exit.
 */
export function parseArgs(argv, { flags = [], options = [] } = {}, usage = '') {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const m = arg.match(/^--([a-z][a-z-]*)(?:=(.*))?$/);
    const name = m?.[1];
    if (name && flags.includes(name) && m[2] === undefined) {
      out[name] = true;
    } else if (name && options.includes(name)) {
      const value = m[2] ?? argv[++i];
      if (value === undefined || value.startsWith('--')) fail(`--${name} needs a value.\n${usage}`);
      out[name] = value;
    } else {
      fail(`Unknown argument ${arg}.\n${usage}`);
    }
  }
  return out;
}

let devVarsCache;
/** Parse web/.dev.vars into an object. Never prints a value. Empty when the file is missing. */
export function readDevVars() {
  if (devVarsCache) return devVarsCache;
  const path = join(WEB_DIR, '.dev.vars');
  const vars = {};
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  devVarsCache = vars;
  return vars;
}

/* ── Scrubbers, mirroring functions/_lib/airtable.ts (text, tag, hostname, sanitizeTracking). ── */

const TAG = /^[a-z0-9._-]{1,60}$/;
const VISIT_ID = /^[0-9a-f-]{8,64}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T[\d:.Z+-]{1,32}$/;

/** A trimmed string capped at `max` characters, or '' for anything that is not a string. */
export const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export function tag(value) {
  const t = text(value, 60).toLowerCase();
  return TAG.test(t) ? t : '';
}

export function hostname(value) {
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

/** Keeps only values that pass the allowlists; undefined when nothing survives. */
export function sanitizeTracking(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  const ref = tag(raw.ref);
  if (ref) out.ref = ref;
  const utmSource = tag(raw.utmSource);
  if (utmSource) out.utmSource = utmSource;
  const utmMedium = tag(raw.utmMedium);
  if (utmMedium) out.utmMedium = utmMedium;
  const utmCampaign = tag(raw.utmCampaign);
  if (utmCampaign) out.utmCampaign = utmCampaign;
  const referrer = hostname(raw.referrer);
  if (referrer) out.referrer = referrer;
  const visitId = text(raw.visitId, 64).toLowerCase();
  if (VISIT_ID.test(visitId)) out.visitId = visitId;
  const firstSeenAt = text(raw.firstSeenAt, 40);
  if (ISO_DATE.test(firstSeenAt)) out.firstSeenAt = firstSeenAt;
  return Object.keys(out).length ? out : undefined;
}

/** Configured options only, deduped, in the order given. Accepts an array or a comma-separated string. */
export function pickOptions(value, options) {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const allowed = new Set(options);
  const picked = parts.filter((p) => typeof p === 'string').map((p) => p.trim()).filter((p) => allowed.has(p));
  return [...new Set(picked)];
}

/* ── Wrangler / KV ── */

const localWrangler = join(WEB_DIR, 'node_modules', '.bin', 'wrangler');
const wrangler = existsSync(localWrangler) ? localWrangler : 'wrangler';

async function runWrangler(argv) {
  try {
    const { stdout } = await run(wrangler, argv, { cwd: WEB_DIR, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (err) {
    const detail = err && typeof err === 'object' && 'stderr' in err && err.stderr ? err.stderr : err?.message ?? err;
    throw new Error(`wrangler ${argv.slice(0, 3).join(' ')} failed: ${redact(detail).slice(0, 500)}`);
  }
}

async function wranglerJson(argv) {
  const stdout = await runWrangler(argv);
  // Skip any banner lines before the JSON body.
  const start = stdout.search(/^\s*[[{]/m);
  if (start < 0) throw new Error(`wrangler ${argv.slice(0, 3).join(' ')} printed no JSON`);
  return JSON.parse(stdout.slice(start));
}

/** A private temp dir (0700) for files holding member data. Remove it with `rmSync(dir, { recursive: true, force: true })`. */
function privateTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** Every `signup:` key name in the live namespace. */
export async function listKvSignupKeys() {
  const keys = await wranglerJson(['kv', 'key', 'list', '--namespace-id', NAMESPACE_ID, '--remote', '--prefix', SIGNUP_PREFIX]);
  return keys.map((k) => k?.name).filter((n) => typeof n === 'string' && n.startsWith(SIGNUP_PREFIX));
}

/**
 * Every signup in the live namespace as `{ key, record }`. `record` is the
 * parsed JSON, or null when the value is missing or unreadable.
 */
export async function getKvSignups(keyNames) {
  const names = keyNames ?? (await listKvSignupKeys());
  const dir = privateTempDir('chapter-notes-kv-');
  const out = [];
  try {
    for (let i = 0; i < names.length; i += KV_CHUNK) {
      const chunk = names.slice(i, i + KV_CHUNK);
      const file = join(dir, 'keys.json');
      writeFileSync(file, JSON.stringify(chunk), { mode: 0o600 });
      const values = await wranglerJson(['kv', 'bulk', 'get', '--namespace-id', NAMESPACE_ID, '--remote', file]);
      for (const key of chunk) {
        const entry = values[key];
        // wrangler 4 returns { key: "<json>" }; some versions wrap it as { key: { value: "<json>" } }.
        const raw = entry && typeof entry === 'object' && 'value' in entry ? entry.value : entry;
        let record = null;
        try {
          record = typeof raw === 'string' ? JSON.parse(raw) : raw && typeof raw === 'object' ? raw : null;
        } catch {
          record = null;
        }
        out.push({ key, record: record && typeof record === 'object' ? record : null });
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}

/** Write `[{ key, value }]` (value a string) to the live namespace with one bulk put. Overwrites, so callers filter first. */
export async function putKvBulk(entries) {
  if (!entries.length) return;
  const dir = privateTempDir('chapter-notes-kv-put-');
  try {
    const file = join(dir, 'entries.json');
    writeFileSync(file, JSON.stringify(entries), { mode: 0o600 });
    await runWrangler(['kv', 'bulk', 'put', file, '--namespace-id', NAMESPACE_ID, '--remote']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/* ── Airtable ── */

/**
 * Every row of a table as `{ id, createdTime, fields }`, paging 100 at a time.
 * Airtable allows 5 requests a second per base and asks for 30 s after a 429.
 */
export async function airtableListAll({ key, base, table }) {
  const records = [];
  let offset = '';
  do {
    const url = `https://api.airtable.com/v0/${base}/${encodeURIComponent(table)}?pageSize=100${offset ? `&offset=${encodeURIComponent(offset)}` : ''}`;
    let page;
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { headers: { authorization: `Bearer ${key}` } });
      if (res.status === 429 && attempt < 3) {
        await sleep(30_000);
        continue;
      }
      page = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Airtable GET ${res.status}: ${redact(JSON.stringify(page.error ?? page)).slice(0, 300)}`);
      break;
    }
    records.push(...(page.records ?? []));
    offset = page.offset ?? '';
    if (offset) await sleep(250);
  } while (offset);
  return records;
}

/* ── Resend ── */

const RESEND_BASE = 'https://api.resend.com';
/* The team limit is 10 requests a second; stay near 4.5. */
const RESEND_GAP_MS = 220;
const RESEND_MAX_429 = 6;
let lastResendAt = 0;

/** True when web/.dev.vars has RESEND_API_KEY. */
export const hasResendKey = () => !!readDevVars().RESEND_API_KEY;

/**
 * One Resend API call, throttled and retried on 429 (honoring retry-after).
 * Never throws on an HTTP error: returns `{ ok, status, data }` and the caller
 * decides. Only 429s are retried, so a POST is never sent twice after the
 * server accepted it. `init` is `{ method, body }`; body is JSON-encoded.
 */
export async function resend(path, init = {}) {
  const key = readDevVars().RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY is not set in web/.dev.vars.');
  const method = init.method ?? 'GET';
  for (let attempt = 0; ; attempt++) {
    const wait = lastResendAt + RESEND_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastResendAt = Date.now();
    const res = await fetch(`${RESEND_BASE}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    if (res.status === 429 && attempt < RESEND_MAX_429) {
      const after = Number(res.headers.get('retry-after'));
      await sleep((Number.isFinite(after) && after > 0 ? after : 1) * 1000 + 100);
      continue;
    }
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  }
}

/** A short, redacted reason for a failed Resend call: status, error name, message. */
export function resendError(res) {
  const name = res?.data?.name ? ` ${res.data.name}` : '';
  const message = res?.data?.message ? `: ${redact(res.data.message).slice(0, 200)}` : '';
  return `${res?.status ?? '?'}${name}${message}`;
}

/** Status and error name only, for per-person failures (aggregated, so nothing personal leaks). */
export const resendReason = (res) => `${res?.status ?? '?'}${res?.data?.name ? ` ${res.data.name}` : ''}`;

/** Every segment (Resend's free plan allows 3). Throws on failure. */
export async function listSegments() {
  const res = await resend('/segments?limit=100');
  if (!res.ok) throw new Error(`Resend GET /segments failed: ${resendError(res)}`);
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

/**
 * Every contact in a segment, following the `has_more` / `after` cursor.
 * The API has no count field, so callers count this list. Throws on failure.
 */
export async function listSegmentContacts(segmentId) {
  const contacts = [];
  let after = '';
  for (;;) {
    const res = await resend(`/segments/${encodeURIComponent(segmentId)}/contacts?limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    if (!res.ok) throw new Error(`Resend GET segment contacts failed: ${resendError(res)}`);
    const page = Array.isArray(res.data?.data) ? res.data.data : [];
    contacts.push(...page);
    const last = page[page.length - 1]?.id;
    if (!res.data?.has_more || !last || last === after) break;
    after = last;
  }
  return contacts;
}

/** `{ total, subscribed }` for a segment's contacts. */
export function countContacts(contacts) {
  return { total: contacts.length, subscribed: contacts.filter((c) => c?.unsubscribed !== true).length };
}

/** The segment with this exact name, or undefined. */
export async function findSegment(name) {
  return (await listSegments()).find((s) => s?.name === name);
}

/** Find the segment by exact name, or create it. Returns `{ segment, created }`. Throws on failure. */
export async function findOrCreateSegment(name) {
  const existing = await findSegment(name);
  if (existing) return { segment: existing, created: false };
  const res = await resend('/segments', { method: 'POST', body: { name } });
  if (!res.ok || !res.data?.id) throw new Error(`Resend POST /segments failed: ${resendError(res)}`);
  return { segment: { id: res.data.id, name }, created: true };
}

/** GET one contact by email. `{ status, contact }`: status 404 means it does not exist. */
export async function getContact(email) {
  const res = await resend(`/contacts/${encodeURIComponent(email)}`);
  return { res, status: res.status, contact: res.ok ? res.data : null };
}

/**
 * Add an existing contact (id or email) to a segment. Already being a member
 * counts as success (409, or a 400 / 422 that says "already"), as in
 * functions/_lib/resend.ts. Call it after every create too: Resend may ignore
 * the `segments` field of POST /contacts.
 */
export async function addToSegment(idOrEmail, segmentId) {
  const res = await resend(`/contacts/${encodeURIComponent(idOrEmail)}/segments/${encodeURIComponent(segmentId)}`, { method: 'POST' });
  if (res.ok) return res;
  const already = res.status === 409 || ((res.status === 400 || res.status === 422) && /already/i.test(String(res.data?.message ?? '')));
  return already ? { ...res, ok: true } : res;
}

/** Split a name into Resend's first_name (first word) and last_name (the rest). */
export function splitName(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  return { first_name: parts[0] ?? '', last_name: parts.slice(1).join(' ') };
}
