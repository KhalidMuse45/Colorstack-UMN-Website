/**
 * Copy join signups from Cloudflare KV (the record of truth) into the Airtable
 * Mailing List base, table "Signups" (app3FyCuGtYPVRFE5 / tbl59icRiZet1b1CQ,
 * the same target as functions/api/join.ts; see airtableDefaults in
 * content/apply.ts). Never the intern applications base. Used once to migrate
 * the signups that predate the Airtable mirror, and any time later to re-sync
 * signups whose live mirror failed. The 17 signups from before 2026-11-29 are
 * already in the Mailing List base.
 *
 * Run from web/:
 *   node scripts/sync-signups.mjs              dry run: prints counts, writes nothing
 *   node scripts/sync-signups.mjs --write      upsert every signup, merging on Email
 *   add --umn-only to skip addresses that are not @umn.edu
 *
 * Needs `wrangler login` (reads the live namespace with --remote) and
 * AIRTABLE_API_KEY in web/.dev.vars (AIRTABLE_JOIN_BASE_ID and
 * AIRTABLE_JOIN_TABLE optional overrides). Prints counts only: never names,
 * emails, or the secrets.
 *
 * Upserts are safe to repeat. A row already in Airtable for the same email
 * is updated with the KV values, not duplicated.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

const NAMESPACE_ID = 'cc5b1dcd046044b994581f44bec44ee7';
/* Mailing List base and Signups table. Mirrors airtableDefaults.joinBase / joinTable in content/apply.ts. */
const JOIN_BASE = 'app3FyCuGtYPVRFE5';
const JOIN_TABLE = 'tbl59icRiZet1b1CQ';
const PREFIX = 'signup:';
const KV_CHUNK = 100;
const AIRTABLE_BATCH = 10;
const UMN_EMAIL = /^[^\s@]+@umn\.edu$/i;

/*
 * Column names and options, mirroring applyFields, joinColumns,
 * joinedFromOptions and trackingColumns in content/apply.ts, and
 * signupFields() in functions/api/join.ts. A plain Node script cannot import
 * that TypeScript, so keep the two in step.
 */
const COLUMNS = {
  name: 'Name',
  email: 'Email',
  year: 'Year',
  major: 'Major',
  pronouns: 'Pronouns',
  interests: 'Interests',
  linkedin: 'LinkedIn',
  why: 'Why ColorStack',
  newsletter: 'Newsletter',
  signedUpAt: 'Signed Up At',
  joinedFrom: 'Joined From',
};
const TRACKING_COLUMNS = {
  source: 'Source',
  utmMedium: 'UTM Medium',
  utmCampaign: 'UTM Campaign',
  referrer: 'Referrer Domain',
  visitId: 'Visit ID',
  firstSeenAt: 'First Seen At',
};
const YEARS = ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Grad'];
const INTERESTS = ['Workshops', 'Leadership', 'Community', 'Professional Development'];
const JOINED_FROM = ['Join page', 'Apply page'];
const DEFAULT_JOINED_FROM = 'Join page';

const args = new Set(process.argv.slice(2));
const WRITE = args.has('--write');
const UMN_ONLY = args.has('--umn-only');
for (const arg of args) {
  if (arg !== '--write' && arg !== '--umn-only') {
    console.error(`Unknown option ${arg}. Use --write and/or --umn-only.`);
    process.exit(1);
  }
}

const webDir = fileURLToPath(new URL('..', import.meta.url));
const localWrangler = join(webDir, 'node_modules', '.bin', 'wrangler');
const wrangler = existsSync(localWrangler) ? localWrangler : 'wrangler';

/** Keep emails out of anything this script prints, error text included. */
const redact = (s) => String(s).replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '<redacted>');

function readDevVars() {
  const path = join(webDir, '.dev.vars');
  if (!existsSync(path)) return {};
  const vars = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return vars;
}

async function wranglerJson(argv) {
  try {
    const { stdout } = await run(wrangler, argv, { cwd: webDir, maxBuffer: 64 * 1024 * 1024 });
    const start = stdout.search(/[[{]/);
    if (start < 0) throw new Error('no JSON in wrangler output');
    return JSON.parse(stdout.slice(start));
  } catch (err) {
    const detail = err && typeof err === 'object' && 'stderr' in err && err.stderr ? err.stderr : err?.message ?? err;
    throw new Error(`wrangler ${argv.slice(0, 3).join(' ')} failed: ${redact(detail).slice(0, 500)}`);
  }
}

/** Every signup in the live namespace as [key, rawValue] pairs. */
async function readSignups() {
  const keys = await wranglerJson(['kv', 'key', 'list', '--namespace-id', NAMESPACE_ID, '--remote', '--prefix', PREFIX]);
  const names = keys.map((k) => k.name).filter((n) => typeof n === 'string' && n.startsWith(PREFIX));
  const dir = mkdtempSync(join(tmpdir(), 'sync-signups-'));
  const pairs = [];
  try {
    for (let i = 0; i < names.length; i += KV_CHUNK) {
      const chunk = names.slice(i, i + KV_CHUNK);
      const file = join(dir, 'keys.json');
      writeFileSync(file, JSON.stringify(chunk));
      const values = await wranglerJson(['kv', 'bulk', 'get', '--namespace-id', NAMESPACE_ID, '--remote', file]);
      for (const name of chunk) {
        const entry = values[name];
        // wrangler 4 returns { key: "<json>" }; some versions wrap it as { key: { value: "<json>" } }.
        const raw = entry && typeof entry === 'object' && 'value' in entry ? entry.value : entry;
        pairs.push([name, raw]);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return pairs;
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** A KV signup as Airtable fields, the same row join.ts writes. Null when unreadable. */
function toFields(key, raw) {
  let record;
  try {
    record = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  if (!record || typeof record !== 'object') return null;
  const email = (str(record.email) || key.slice(PREFIX.length)).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

  const fields = {};
  const put = (column, value) => {
    if (column && value !== '' && value !== undefined && value !== null) fields[column] = value;
  };
  put(COLUMNS.name, str(record.name));
  put(COLUMNS.email, email);
  put(COLUMNS.year, YEARS.includes(str(record.year)) ? str(record.year) : '');
  put(COLUMNS.major, str(record.major));
  put(COLUMNS.pronouns, str(record.pronouns));
  const interests = Array.isArray(record.interests) ? record.interests : str(record.interests).split(',');
  put(COLUMNS.interests, [...new Set(interests.map(str).filter((i) => INTERESTS.includes(i)))].join(', '));
  put(COLUMNS.linkedin, str(record.linkedin));
  put(COLUMNS.why, str(record.why));
  put(COLUMNS.newsletter, record.newsletter === true);
  put(COLUMNS.signedUpAt, Number.isNaN(Date.parse(str(record.submittedAt))) ? '' : str(record.submittedAt));
  put(COLUMNS.joinedFrom, JOINED_FROM.includes(record.joinedFrom) ? record.joinedFrom : DEFAULT_JOINED_FROM);

  // Tracking was scrubbed by the server before it reached KV.
  const t = record.tracking && typeof record.tracking === 'object' ? record.tracking : {};
  put(TRACKING_COLUMNS.source, str(t.ref) || str(t.utmSource));
  put(TRACKING_COLUMNS.utmMedium, str(t.utmMedium));
  put(TRACKING_COLUMNS.utmCampaign, str(t.utmCampaign));
  put(TRACKING_COLUMNS.referrer, str(t.referrer));
  put(TRACKING_COLUMNS.visitId, str(t.visitId));
  put(TRACKING_COLUMNS.firstSeenAt, str(t.firstSeenAt));
  return { email, fields };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function airtable(env, method, query, body) {
  const url = `https://api.airtable.com/v0/${env.base}/${encodeURIComponent(env.table)}${query}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${env.key}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    // Airtable allows 5 requests a second per base and asks for 30 s after a 429.
    if (res.status === 429 && attempt < 3) {
      await sleep(30_000);
      continue;
    }
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Airtable ${method} ${res.status}: ${redact(JSON.stringify(payload.error ?? payload)).slice(0, 300)}`);
    await sleep(250);
    return payload;
  }
}

/** Lowercased Email of every row already in the table, with a count per email. */
async function readAirtableEmails(env) {
  const counts = new Map();
  let offset = '';
  do {
    const query = `?pageSize=100&fields%5B%5D=${encodeURIComponent(COLUMNS.email)}${offset ? `&offset=${encodeURIComponent(offset)}` : ''}`;
    const page = await airtable(env, 'GET', query);
    for (const row of page.records ?? []) {
      const email = str(row.fields?.[COLUMNS.email]).toLowerCase();
      if (email) counts.set(email, (counts.get(email) ?? 0) + 1);
    }
    offset = page.offset ?? '';
  } while (offset);
  return counts;
}

async function main() {
  const vars = readDevVars();
  const env = {
    key: vars.AIRTABLE_API_KEY || process.env.AIRTABLE_API_KEY,
    base: vars.AIRTABLE_JOIN_BASE_ID || process.env.AIRTABLE_JOIN_BASE_ID || JOIN_BASE,
    table: vars.AIRTABLE_JOIN_TABLE || process.env.AIRTABLE_JOIN_TABLE || JOIN_TABLE,
  };
  if (!env.key) {
    console.error('AIRTABLE_API_KEY must be set in web/.dev.vars.');
    process.exit(1);
  }

  console.log(WRITE ? 'Mode: WRITE (upserting into Airtable)' : 'Mode: dry run (nothing is written)');
  const pairs = await readSignups();
  const rows = [];
  let unreadable = 0;
  let umn = 0;
  let other = 0;
  for (const [key, raw] of pairs) {
    const row = toFields(key, raw);
    if (!row) {
      unreadable++;
      continue;
    }
    if (UMN_EMAIL.test(row.email)) umn++;
    else other++;
    if (UMN_ONLY && !UMN_EMAIL.test(row.email)) continue;
    rows.push(row);
  }

  const existing = await readAirtableEmails(env);
  const already = rows.filter((r) => existing.has(r.email)).length;
  const duplicated = [...existing.values()].filter((n) => n > 1).length;

  console.log(`KV signups: ${pairs.length}`);
  console.log(`  @umn.edu: ${umn}`);
  console.log(`  other addresses: ${other}${UMN_ONLY ? ' (skipped, --umn-only)' : ''}`);
  if (unreadable) console.log(`  unreadable, skipped: ${unreadable}`);
  console.log(`Airtable "${env.table}" rows now: ${[...existing.values()].reduce((a, b) => a + b, 0)}`);
  console.log(`  to sync: ${rows.length}`);
  console.log(`  already in Airtable (would be updated): ${already}`);
  console.log(`  not in Airtable (would be created): ${rows.length - already}`);
  if (duplicated) console.log(`  warning: ${duplicated} email(s) appear in more than one Airtable row; upserts for those will fail until the extra rows are removed`);

  if (!WRITE) {
    console.log('Dry run: nothing written. Re-run with --write to upsert.');
    return;
  }

  let created = 0;
  let updated = 0;
  let failed = 0;
  for (let i = 0; i < rows.length; i += AIRTABLE_BATCH) {
    const batch = rows.slice(i, i + AIRTABLE_BATCH);
    try {
      const res = await airtable(env, 'PATCH', '', {
        performUpsert: { fieldsToMergeOn: [COLUMNS.email] },
        records: batch.map((r) => ({ fields: r.fields })),
        typecast: false,
      });
      created += res.createdRecords?.length ?? 0;
      updated += res.updatedRecords?.length ?? 0;
    } catch (err) {
      failed += batch.length;
      console.error(`Batch ${i / AIRTABLE_BATCH + 1} failed: ${redact(err.message)}`);
    }
  }
  console.log(`Done. Created ${created}, updated ${updated}, failed ${failed}.`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(redact(err?.message ?? err));
  process.exit(1);
});
