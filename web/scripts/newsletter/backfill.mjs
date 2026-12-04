/**
 * Load KV signups (signup:*) into Resend as contacts in the Chapter Notes
 * segment. Resend is the truth for "subscribed" once a contact exists: a
 * later run never changes an existing contact's unsubscribed flag, so it can
 * neither unsubscribe someone who confirmed through /newsletter nor
 * resubscribe someone who unsubscribed.
 *
 * Run from web/:
 *   node scripts/newsletter/backfill.mjs                 dry run: reads KV and Resend, writes nothing
 *   node scripts/newsletter/backfill.mjs --write         create / update contacts and segment membership
 *   add --umn-only to leave out addresses that are not @umn.edu
 *
 * Needs `wrangler login`, and RESEND_API_KEY (Full access) plus
 * RESEND_SEGMENT_ID in web/.dev.vars. Without the key, the dry run reports
 * KV-only counts and skips the Resend lookups.
 *
 * Per person:
 *   - no contact yet: create it with unsubscribed = !newsletter, first_name =
 *     first word of the name, last_name = the rest, then add it to the
 *     segment explicitly (the create body names the segment too, but Resend
 *     may ignore that field; already a member counts as success);
 *   - contact exists: unsubscribed is never changed, in either direction.
 *     Only an empty first_name is filled, and the contact is added to the
 *     segment when it is not there. Contacts whose subscription differs from
 *     KV are counted, and left as Resend has them.
 * Prints counts only.
 */
import {
  CAPS,
  EMAIL_SHAPE,
  SIGNUP_PREFIX,
  addToSegment,
  countContacts,
  fail,
  getContact,
  getKvSignups,
  hasResendKey,
  isUmn,
  listSegmentContacts,
  parseArgs,
  readDevVars,
  redact,
  resend,
  resendReason,
  splitName,
  text,
} from './lib.mjs';

const USAGE = 'Usage: node scripts/newsletter/backfill.mjs [--write] [--umn-only]';
const args = parseArgs(process.argv.slice(2), { flags: ['write', 'umn-only'] }, USAGE);
const WRITE = !!args.write;
const UMN_ONLY = !!args['umn-only'];

/** KV signups as `{ email, name, newsletter }`, with counts of what was left out. */
async function readPeople() {
  const signups = await getKvSignups();
  const people = [];
  const counts = { kv: signups.length, umn: 0, other: 0, excluded: 0, unreadable: 0 };
  for (const { key, record } of signups) {
    const email = (text(record?.email, CAPS.email) || key.slice(SIGNUP_PREFIX.length)).toLowerCase();
    if (!record || !EMAIL_SHAPE.test(email)) {
      counts.unreadable++;
      continue;
    }
    if (isUmn(email)) counts.umn++;
    else counts.other++;
    if (UMN_ONLY && !isUmn(email)) {
      counts.excluded++;
      continue;
    }
    people.push({ email, name: text(record.name, CAPS.name), newsletter: record.newsletter === true });
  }
  return { people, counts };
}

async function main() {
  const vars = readDevVars();
  const segmentId = vars.RESEND_SEGMENT_ID;
  if (WRITE && !hasResendKey()) fail('--write needs RESEND_API_KEY (Full access) in web/.dev.vars.');
  if (WRITE && !segmentId) fail('--write needs RESEND_SEGMENT_ID in web/.dev.vars. Create the segment with scripts/newsletter/segments.mjs --create "Chapter Notes".');

  console.log(WRITE ? 'Mode: WRITE (changing Resend contacts)' : 'Mode: dry run (nothing is written)');
  const { people, counts } = await readPeople();
  const yes = people.filter((p) => p.newsletter).length;

  console.log(`KV signups: ${counts.kv}`);
  console.log(`  @umn.edu: ${counts.umn}`);
  console.log(`  other addresses: ${counts.other}${UMN_ONLY ? ' (left out, --umn-only)' : ''}`);
  if (counts.unreadable) console.log(`  unreadable or no valid email, skipped: ${counts.unreadable}`);
  console.log(`In scope: ${people.length} (newsletter yes: ${yes}, no: ${people.length - yes})`);

  if (!hasResendKey()) {
    console.log('Resend lookups skipped: RESEND_API_KEY is not set in web/.dev.vars.');
    console.log(`If none of them are in Resend yet: would create ${people.length} (subscribed ${yes} / unsubscribed ${people.length - yes}), all in the segment.`);
    return;
  }

  // Segment membership, read once instead of once per person.
  let members = null;
  if (segmentId) {
    try {
      const list = await listSegmentContacts(segmentId);
      members = new Set(list.flatMap((c) => [c?.id, String(c?.email ?? '').toLowerCase()]).filter(Boolean));
      const { total, subscribed } = countContacts(list);
      console.log(`Segment RESEND_SEGMENT_ID now: ${total} contact(s), ${subscribed} subscribed`);
    } catch (err) {
      fail(err.message);
    }
  } else {
    console.log('RESEND_SEGMENT_ID is not set in web/.dev.vars: segment membership not checked.');
  }

  const n = { createSub: 0, createUnsub: 0, fillName: 0, addSeg: 0, fine: 0, keptUnsub: 0, keptSub: 0, errors: 0 };
  const done = { created: 0, named: 0, added: 0 };
  const reasons = new Map();
  const failed = (res) => {
    n.errors++;
    const r = resendReason(res);
    reasons.set(r, (reasons.get(r) ?? 0) + 1);
  };

  for (const p of people) {
    const { res, status, contact } = await getContact(p.email);
    const names = splitName(p.name);

    if (status === 404) {
      if (p.newsletter) n.createSub++;
      else n.createUnsub++;
      if (!WRITE) continue;
      const created = await resend('/contacts', {
        method: 'POST',
        body: { email: p.email, ...names, unsubscribed: !p.newsletter, segments: [{ id: segmentId }] },
      });
      if (!created.ok) {
        failed(created);
        continue;
      }
      done.created++;
      // Always add explicitly: Resend may ignore `segments` on create.
      const added = await addToSegment(created.data?.id || p.email, segmentId);
      if (!added.ok) failed(added);
      continue;
    }
    if (!contact) {
      failed(res);
      continue;
    }

    // Resend is the truth once a contact exists: its unsubscribed flag is never changed here.
    if (p.newsletter && contact.unsubscribed === true) n.keptUnsub++;
    if (!p.newsletter && contact.unsubscribed === false) n.keptSub++;
    const fillName = !text(contact.first_name, CAPS.name) && !!names.first_name;
    const needSeg = !!members && !members.has(contact.id) && !members.has(p.email);
    if (!fillName && !needSeg) {
      n.fine++;
      continue;
    }
    if (fillName) n.fillName++;
    if (needSeg) n.addSeg++;
    if (!WRITE) continue;

    if (fillName) {
      const patched = await resend(`/contacts/${encodeURIComponent(p.email)}`, { method: 'PATCH', body: { first_name: names.first_name } });
      if (patched.ok) done.named++;
      else failed(patched);
    }
    if (needSeg) {
      const added = await addToSegment(contact.id ?? p.email, segmentId);
      if (added.ok) done.added++;
      else failed(added);
    }
  }

  const verb = WRITE ? '' : 'would ';
  console.log(`Resend:`);
  console.log(`  ${verb}create: ${n.createSub + n.createUnsub} (subscribed ${n.createSub} / unsubscribed ${n.createUnsub}), each then added to the segment`);
  console.log(`  existing contacts: subscription never changed (Resend is the truth once a contact exists)`);
  console.log(`    ${verb}fill empty first name: ${n.fillName}`);
  console.log(`    ${verb}add to segment: ${n.addSeg}`);
  console.log(`    already fine: ${n.fine}`);
  console.log(`    left unsubscribed although KV says yes: ${n.keptUnsub}`);
  console.log(`    left subscribed although KV says no: ${n.keptSub}`);
  console.log(`  skipped: ${counts.unreadable + counts.excluded}`);
  console.log(`  errors: ${n.errors}`);
  for (const [reason, count] of reasons) console.log(`    ${reason}: ${count}`);

  if (!WRITE) {
    console.log('Dry run: nothing written. Re-run with --write to apply.');
    return;
  }
  console.log(`Done. Created ${done.created}, filled first name ${done.named}, added to segment ${done.added}, errors ${n.errors}.`);
  if (n.errors) process.exitCode = 1;
}

main().catch((err) => {
  console.error(redact(err?.message ?? err));
  process.exit(1);
});
