/**
 * List or create Resend segments for Chapter Notes.
 *
 * Run from web/:
 *   node scripts/newsletter/segments.mjs                    list segments: name, id, contact count
 *   node scripts/newsletter/segments.mjs --create "<name>"  create the segment unless one with that name exists; prints its id
 *
 * Needs RESEND_API_KEY (Full access) in web/.dev.vars. Put the Chapter Notes
 * segment's id in web/.dev.vars as RESEND_SEGMENT_ID for backfill.mjs and
 * broadcast.mjs. Resend's free plan allows 3 segments. Segment names and ids
 * are printed; contacts are counted, never listed.
 */
import { countContacts, fail, findOrCreateSegment, hasResendKey, listSegmentContacts, listSegments, parseArgs, readDevVars, redact } from './lib.mjs';

const USAGE = 'Usage: node scripts/newsletter/segments.mjs [--create "<name>"]';
const args = parseArgs(process.argv.slice(2), { options: ['create'] }, USAGE);
const FREE_PLAN_SEGMENTS = 3;

async function main() {
  if (!hasResendKey()) fail('RESEND_API_KEY is not set in web/.dev.vars. Add a Full access key there (never paste it in chat), then re-run.');
  const configured = readDevVars().RESEND_SEGMENT_ID;

  if (args.create !== undefined) {
    const name = args.create.trim();
    if (!name || name.length > 100) fail('--create needs a segment name of 1 to 100 characters.');
    const before = await listSegments();
    if (!before.some((s) => s?.name === name) && before.length >= FREE_PLAN_SEGMENTS) {
      console.log(`Note: ${before.length} segments exist and the free plan allows ${FREE_PLAN_SEGMENTS}; Resend may refuse this.`);
    }
    const { segment, created } = await findOrCreateSegment(name);
    console.log(`${created ? 'Created' : 'Already exists'}: "${segment.name}" ${segment.id}`);
    if (created) console.log('For the main list, set RESEND_SEGMENT_ID to this id in web/.dev.vars.');
    return;
  }

  const segments = await listSegments();
  console.log(`Segments: ${segments.length} (free plan allows ${FREE_PLAN_SEGMENTS})`);
  for (const s of segments) {
    let count;
    try {
      const { total, subscribed } = countContacts(await listSegmentContacts(s.id));
      count = `${total} contact(s), ${subscribed} subscribed`;
    } catch (err) {
      count = `count failed (${redact(err.message).slice(0, 120)})`;
    }
    console.log(`  "${s.name}"  ${s.id}  ${count}${s.id === configured ? '  <- RESEND_SEGMENT_ID' : ''}`);
  }
  if (configured && !segments.some((s) => s.id === configured)) console.log('Warning: RESEND_SEGMENT_ID does not match any segment.');
  if (!configured) console.log('RESEND_SEGMENT_ID is not set in web/.dev.vars.');
}

main().catch((err) => {
  console.error(redact(err?.message ?? err));
  process.exit(1);
});
