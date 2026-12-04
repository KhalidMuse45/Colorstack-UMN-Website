/**
 * Copy Airtable Signups rows that are missing from KV into KV, so KV stays
 * the record of truth and backfill.mjs sees everyone. Made for the in-person
 * event signups (Source = event) that were added straight to the Mailing
 * List base (app3FyCuGtYPVRFE5 / tbl59icRiZet1b1CQ) and never went through
 * /api/join.
 *
 * Run from web/:
 *   node scripts/newsletter/airtable-to-kv.mjs           dry run: prints counts, writes nothing
 *   node scripts/newsletter/airtable-to-kv.mjs --write   create the missing signup:<email> keys
 *
 * Needs `wrangler login` and AIRTABLE_API_KEY in web/.dev.vars
 * (AIRTABLE_JOIN_BASE_ID / AIRTABLE_JOIN_TABLE optional overrides).
 *
 * Each new key holds the same record functions/api/join.ts stores (its
 * `Signup` type): name, email, year (an allowed option or ''), major,
 * interests, newsletter (true only when the box is ticked), submittedAt (the
 * Airtable row's createdTime), then pronouns / linkedin / why when present,
 * and tracking when anything passes the allowlists. No joinedFrom: these
 * people never saw the form. Event rows get
 * { utmSource: 'event', utmMedium: 'in_person', utmCampaign }.
 *
 * Never overwrites or merges into an existing key: the key list is read
 * again right before the write, and any key that appeared meanwhile is left
 * alone. Rows created less than 10 minutes ago are skipped too: join.ts
 * writes KV before Airtable, so a fresh row may be a live signup whose KV key
 * the listing missed (KV listings can lag), and writing it would overwrite
 * that signup. Prints counts only.
 */
import {
  CAPS,
  EMAIL_SHAPE,
  INTERESTS,
  JOIN_BASE,
  JOIN_TABLE,
  SIGNUP_PREFIX,
  YEARS,
  airtableListAll,
  fail,
  isUmn,
  listKvSignupKeys,
  parseArgs,
  pickOptions,
  putKvBulk,
  readDevVars,
  redact,
  sanitizeTracking,
  tag,
  text,
} from './lib.mjs';

const USAGE = 'Usage: node scripts/newsletter/airtable-to-kv.mjs [--write]';
const args = parseArgs(process.argv.slice(2), { flags: ['write'] }, USAGE);
const WRITE = !!args.write;

/** Rows younger than this may be live /api/join signups; leave them for a later run. */
const MIN_ROW_AGE_MS = 10 * 60 * 1000;

/* Signups column names, mirroring applyFields and trackingColumns in content/apply.ts. */
const COL = {
  name: 'Name',
  email: 'Email',
  year: 'Year',
  major: 'Major',
  pronouns: 'Pronouns',
  interests: 'Interests',
  linkedin: 'LinkedIn',
  why: 'Why ColorStack',
  newsletter: 'Newsletter',
  source: 'Source',
  utmMedium: 'UTM Medium',
  utmCampaign: 'UTM Campaign',
  referrer: 'Referrer Domain',
  visitId: 'Visit ID',
  firstSeenAt: 'First Seen At',
};

/** Tracking for a row: the fixed event shape, or whatever of the row's tracking columns passes the allowlists. */
function trackingFor(f) {
  if (tag(f[COL.source]) === 'event') {
    const campaign = tag(f[COL.utmCampaign]);
    return { utmSource: 'event', utmMedium: 'in_person', ...(campaign ? { utmCampaign: campaign } : {}) };
  }
  // join.ts writes Source = ref || utmSource. With UTM values beside it, it was utm_source; alone, a share tag.
  const hasUtm = !!(tag(f[COL.utmMedium]) || tag(f[COL.utmCampaign]));
  return sanitizeTracking({
    [hasUtm ? 'utmSource' : 'ref']: f[COL.source],
    utmMedium: f[COL.utmMedium],
    utmCampaign: f[COL.utmCampaign],
    referrer: f[COL.referrer],
    visitId: f[COL.visitId],
    firstSeenAt: f[COL.firstSeenAt],
  });
}

/** The KV record for one Airtable row, key order as join.ts writes it. */
function toSignup(row, name, email) {
  const f = row.fields ?? {};
  const year = text(f[COL.year], CAPS.year);
  const pronouns = text(f[COL.pronouns], CAPS.pronouns);
  const linkedin = text(f[COL.linkedin], CAPS.linkedin);
  const why = typeof f[COL.why] === 'string' ? f[COL.why].replace(/\r\n/g, '\n').trim().slice(0, CAPS.why) : '';
  const tracking = trackingFor(f);
  return {
    name,
    email,
    year: YEARS.includes(year) ? year : '',
    major: text(f[COL.major], CAPS.major),
    interests: pickOptions(f[COL.interests], INTERESTS),
    newsletter: f[COL.newsletter] === true,
    submittedAt: row.createdTime,
    ...(pronouns ? { pronouns } : {}),
    ...(linkedin ? { linkedin } : {}),
    ...(why ? { why } : {}),
    ...(tracking ? { tracking } : {}),
  };
}

async function main() {
  const vars = readDevVars();
  const key = vars.AIRTABLE_API_KEY;
  if (!key) fail('AIRTABLE_API_KEY must be set in web/.dev.vars.');
  const base = vars.AIRTABLE_JOIN_BASE_ID || JOIN_BASE;
  const table = vars.AIRTABLE_JOIN_TABLE || JOIN_TABLE;

  console.log(WRITE ? 'Mode: WRITE (creating missing KV keys)' : 'Mode: dry run (nothing is written)');

  const [rows, kvKeys] = await Promise.all([airtableListAll({ key, base, table }), listKvSignupKeys()]);
  const inKv = new Set(kvKeys);

  // Oldest first, so a duplicated email keeps its first row.
  rows.sort((a, b) => String(a.createdTime).localeCompare(String(b.createdTime)));

  const planned = new Map();
  const now = Date.now();
  let already = 0;
  let invalid = 0;
  let duplicate = 0;
  let recent = 0;
  for (const row of rows) {
    const f = row.fields ?? {};
    const name = text(f[COL.name], CAPS.name);
    const email = text(f[COL.email], CAPS.email).toLowerCase();
    if (!name || !EMAIL_SHAPE.test(email) || !row.createdTime) {
      invalid++;
      continue;
    }
    const kvKey = `${SIGNUP_PREFIX}${email}`;
    if (inKv.has(kvKey)) {
      already++;
      continue;
    }
    // An unreadable or future createdTime counts as recent: skipping is the safe side.
    const age = now - Date.parse(row.createdTime);
    if (!(age >= MIN_ROW_AGE_MS)) {
      recent++;
      continue;
    }
    if (planned.has(kvKey)) {
      duplicate++;
      continue;
    }
    planned.set(kvKey, toSignup(row, name, email));
  }

  const records = [...planned.values()];
  const optedOut = records.filter((r) => !r.newsletter).length;
  const nonUmn = records.filter((r) => !isUmn(r.email)).length;
  const withTracking = records.filter((r) => r.tracking).length;
  const events = records.filter((r) => r.tracking?.utmSource === 'event').length;

  console.log(`KV signup: keys now: ${kvKeys.length}`);
  console.log(`Airtable rows read: ${rows.length}`);
  console.log(`  already in KV: ${already}`);
  console.log(`  ${WRITE ? 'to write' : 'would write'}: ${records.length}`);
  console.log(`    newsletter: false: ${optedOut}`);
  console.log(`    non-UMN: ${nonUmn}`);
  console.log(`    with tracking: ${withTracking} (event signups: ${events})`);
  console.log(`  skipped, no name or valid email: ${invalid}`);
  console.log(`  skipped: too recent (created under 10 minutes ago, may be a live signup): ${recent}`);
  if (duplicate) console.log(`  skipped, email repeated in Airtable (oldest row kept): ${duplicate}`);

  if (!WRITE) {
    console.log('Dry run: nothing written. Re-run with --write to create the keys.');
    return;
  }
  if (!records.length) {
    console.log('Nothing to write.');
    return;
  }

  // Read the key list again right before writing: never overwrite a key that appeared since the first read.
  const fresh = new Set(await listKvSignupKeys());
  const entries = [...planned].filter(([k]) => !fresh.has(k)).map(([k, record]) => ({ key: k, value: JSON.stringify(record) }));
  const appeared = planned.size - entries.length;
  if (appeared) console.log(`${appeared} key(s) appeared in KV since the first read; left untouched.`);
  if (!entries.length) {
    console.log('Nothing left to write.');
    return;
  }

  await putKvBulk(entries);
  const after = await listKvSignupKeys();
  console.log(`Wrote ${entries.length} key(s). KV signup: keys now: ${after.length}`);
}

main().catch((err) => {
  console.error(redact(err?.message ?? err));
  process.exit(1);
});
