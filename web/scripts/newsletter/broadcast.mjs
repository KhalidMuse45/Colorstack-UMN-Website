/**
 * Check a built Chapter Notes issue, then create its Resend broadcast as a
 * draft, or send a test of it to a small test segment. There is no mode that
 * sends to the real list: the user sends from the Resend dashboard.
 *
 * Run from web/:
 *   node scripts/newsletter/broadcast.mjs --issue 2026-12           dry run: checks only, writes nothing
 *   node scripts/newsletter/broadcast.mjs --issue 2026-12 --draft   create an unsent broadcast to RESEND_SEGMENT_ID
 *   node scripts/newsletter/broadcast.mjs --issue 2026-12 --test    send it now to the "Chapter Notes Test" segment
 *
 * Reads, under web/emails/chapter-notes/<issue>/:
 *   dist/email.html   built by scripts/newsletter/build.mjs
 *   email.txt         the plain-text part
 *   meta.json         { subject, preheader, issueSlug, title, fromName, fromEmail, replyTo }
 *
 * Checks (always): the unsubscribe placeholder in html and text; html at most
 * 90 KB (Gmail clips near 102 KB); no [PLACEHOLDER] text left; every
 * colorstackumn.org link carries utm_source, utm_medium and utm_campaign
 * (the unsubscribe and "view in browser" links excepted); every <img> has
 * alt, width and an absolute https src (http is a warning, since a local test
 * build may use it, but --draft refuses it).
 *
 * --draft and --test need RESEND_API_KEY (Full access) in web/.dev.vars.
 * --draft also needs RESEND_SEGMENT_ID. --test reads NEWSLETTER_TEST_TO
 * (comma-separated, the user's own addresses, at most 5), creates any that
 * are not contacts yet (subscribed) and adds each to the test segment, always
 * with an explicit segment add (Resend may ignore `segments` on create). It
 * never resubscribes anyone: if a test address is an existing contact that
 * is unsubscribed, it refuses before changing anything. It also refuses when
 * the test segment holds more than 5 contacts or anyone not in
 * NEWSLETTER_TEST_TO. Prints counts, never addresses.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  EMAIL_SHAPE,
  UNSUBSCRIBE_PLACEHOLDER,
  WEB_DIR,
  addToSegment,
  countContacts,
  fail,
  findOrCreateSegment,
  getContact,
  hasResendKey,
  listSegmentContacts,
  parseArgs,
  readDevVars,
  redact,
  resend,
  resendError,
} from './lib.mjs';

const USAGE = 'Usage: node scripts/newsletter/broadcast.mjs --issue YYYY-MM [--draft | --test]';
const args = parseArgs(process.argv.slice(2), { flags: ['draft', 'test'], options: ['issue'] }, USAGE);
const ISSUE = args.issue;
if (!ISSUE || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ISSUE)) fail(`--issue YYYY-MM is required.\n${USAGE}`);
if (args.draft && args.test) fail('Pick one of --draft or --test.');
const MODE = args.draft ? 'draft' : args.test ? 'test' : 'dry';

const MAX_HTML_BYTES = 90 * 1024;
const TEST_SEGMENT = 'Chapter Notes Test';
const MAX_TEST_CONTACTS = 5;
const SITE_HOST = 'colorstackumn.org';
const PLACEHOLDER = /\[[A-Z][A-Z _]*\]/g;
const VIEW_IN_BROWSER = /\b(view|read|open)\b[^<]{0,40}\b(browser|online|web)\b|\bweb version\b/i;
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'];

const ISSUE_DIR = join(WEB_DIR, 'emails', 'chapter-notes', ISSUE);
const FILES = {
  html: join(ISSUE_DIR, 'dist', 'email.html'),
  text: join(ISSUE_DIR, 'email.txt'),
  meta: join(ISSUE_DIR, 'meta.json'),
};
const rel = (p) => relative(WEB_DIR, p);

function loadIssue() {
  const missing = Object.values(FILES).filter((p) => !existsSync(p));
  if (missing.length) {
    const hint = missing.includes(FILES.html) ? `\nBuild the html first with scripts/newsletter/build.mjs for issue ${ISSUE}.` : '';
    fail(`Issue ${ISSUE} is not ready. Missing:\n${missing.map((p) => `  web/${rel(p)}`).join('\n')}${hint}`);
  }
  let meta;
  try {
    meta = JSON.parse(readFileSync(FILES.meta, 'utf8'));
  } catch (err) {
    fail(`web/${rel(FILES.meta)} is not valid JSON: ${err.message}`);
  }
  const need = ['subject', 'fromName', 'fromEmail', 'replyTo'].filter((k) => typeof meta?.[k] !== 'string' || !meta[k].trim());
  if (need.length) fail(`web/${rel(FILES.meta)} is missing: ${need.join(', ')}`);
  if (!EMAIL_SHAPE.test(meta.fromEmail.trim())) fail('meta.json fromEmail is not an email address.');
  return { html: readFileSync(FILES.html, 'utf8'), text: readFileSync(FILES.text, 'utf8'), meta };
}

/** Attributes of one tag as a lowercase-keyed object. A bare attribute maps to ''. */
function parseAttrs(source) {
  const attrs = {};
  const re = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(source))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return attrs;
}

const decodeEntities = (s) => s.replace(/&amp;|&#0*38;|&#x0*26;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'");
const stripTags = (s) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/** Every tag with an href (anchors, VML buttons), except <link> and <base>, with the anchor text where there is one. */
function extractLinks(html) {
  const links = [];
  const re = /<([a-z][\w:-]*)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(html))) {
    const tagName = m[1].toLowerCase();
    if (tagName === 'link' || tagName === 'base') continue;
    const attrs = parseAttrs(m[2]);
    if (!('href' in attrs)) continue;
    let label = attrs.title ?? '';
    if (tagName === 'a') {
      const end = html.indexOf('</a', re.lastIndex);
      if (end > -1) label = `${label} ${stripTags(html.slice(re.lastIndex, end))}`.trim();
    }
    links.push({ href: decodeEntities(attrs.href.trim()), label });
  }
  return links;
}

function isSiteHost(host) {
  return host === SITE_HOST || host.endsWith(`.${SITE_HOST}`);
}

/** Run every pre-check. Returns `{ results, links, size }`; results are { level: 'pass' | 'fail' | 'warn', label }. */
function runChecks({ html, text, meta }) {
  const results = [];
  const add = (ok, label, level = 'fail') => results.push({ level: ok ? 'pass' : level, label });

  // Unsubscribe placeholder.
  const inHtml = html.includes(UNSUBSCRIBE_PLACEHOLDER);
  const inText = text.includes(UNSUBSCRIBE_PLACEHOLDER);
  add(inHtml && inText, `unsubscribe placeholder ${UNSUBSCRIBE_PLACEHOLDER} in html (${inHtml ? 'yes' : 'NO'}) and text (${inText ? 'yes' : 'NO'})`);

  // Size.
  const size = Buffer.byteLength(html, 'utf8');
  add(size <= MAX_HTML_BYTES, `html size ${(size / 1024).toFixed(1)} KB (limit ${MAX_HTML_BYTES / 1024} KB)`);

  // Leftover [PLACEHOLDER] text.
  const found = [...new Set([...html.matchAll(PLACEHOLDER), ...text.matchAll(PLACEHOLDER)].map((x) => x[0]))];
  add(!found.length, found.length ? `placeholders left: ${found.slice(0, 5).join(' ')}${found.length > 5 ? ` (+${found.length - 5} more)` : ''}` : 'no [PLACEHOLDER] text left');

  // Links.
  const links = extractLinks(html).map((l) => {
    const out = { ...l, kind: 'other', missing: [] };
    if (l.href.includes('RESEND_UNSUBSCRIBE_URL')) return { ...out, kind: 'unsubscribe' };
    if (/^mailto:/i.test(l.href)) return { ...out, kind: 'mailto' };
    if (/^(tel:|#)/i.test(l.href)) return { ...out, kind: 'other' };
    let url;
    try {
      url = new URL(l.href);
    } catch {
      return { ...out, kind: 'relative' };
    }
    if (!/^https?:$/.test(url.protocol)) return out;
    if (!isSiteHost(url.hostname.toLowerCase())) return { ...out, kind: 'external', url };
    const exempt = /unsubscribe/i.test(l.label) ? 'unsubscribe' : VIEW_IN_BROWSER.test(l.label) ? 'browser' : '';
    const missing = exempt ? [] : UTM_KEYS.filter((k) => !url.searchParams.get(k));
    return { ...out, kind: 'site', url, exempt, missing };
  });
  const untagged = links.filter((l) => l.kind === 'site' && l.missing.length);
  const relativeLinks = links.filter((l) => l.kind === 'relative');
  add(!untagged.length, untagged.length
    ? `${untagged.length} ${SITE_HOST} link(s) missing UTM: ${untagged.slice(0, 5).map((l) => `${l.url.pathname} (no ${l.missing.join(', ')})`).join('; ')}`
    : `every ${SITE_HOST} link has utm_source, utm_medium, utm_campaign`);
  add(!relativeLinks.length, relativeLinks.length ? `${relativeLinks.length} relative link(s); email links must be absolute` : 'no relative links');
  if (!links.some((l) => l.kind === 'unsubscribe')) add(false, 'no link uses the unsubscribe placeholder as its href', 'warn');

  // Images.
  const imgs = [...html.matchAll(/<img\b([^>]*)>/gi)].map((m, i) => ({ n: i + 1, attrs: parseAttrs(m[1]) }));
  const noAlt = imgs.filter((im) => !('alt' in im.attrs)).map((im) => `#${im.n}`);
  const noWidth = imgs.filter((im) => !im.attrs.width).map((im) => `#${im.n}`);
  const httpSrc = imgs.filter((im) => /^http:\/\//i.test(im.attrs.src ?? '')).map((im) => `#${im.n}`);
  const badSrc = imgs.filter((im) => !/^https?:\/\//i.test(im.attrs.src ?? '')).map((im) => `#${im.n}`);
  add(!noAlt.length, noAlt.length ? `img without alt: ${noAlt.join(' ')}` : `every img (${imgs.length}) has alt`);
  add(!noWidth.length, noWidth.length ? `img without width: ${noWidth.join(' ')}` : `every img (${imgs.length}) has width`);
  add(!badSrc.length, badSrc.length ? `img src not absolute http(s): ${badSrc.join(' ')}` : 'every img src is absolute');
  add(!httpSrc.length, httpSrc.length ? `img src over http, not https: ${httpSrc.join(' ')} (fine for a local test build only)` : 'every img src is https', 'warn');

  // Meta.
  if (meta.issueSlug !== undefined && meta.issueSlug !== ISSUE) add(false, `meta.issueSlug is "${meta.issueSlug}", not "${ISSUE}"`, 'warn');
  if (/@resend\.dev$/i.test(meta.fromEmail.trim())) add(false, 'fromEmail is the resend.dev test sender, which only delivers to the account owner', 'warn');

  return { results, links, size, httpImages: httpSrc.length, imageSrcs: imgs.map((im) => decodeEntities(im.attrs.src ?? '')).filter(Boolean) };
}

/**
 * Fetch every image the way a mail client's image proxy would: each must answer
 * 200 with an image content type. A well-formed URL can still 404 (a wrong
 * --asset-base doubles the path), and then every reader sees broken images.
 */
async function checkImagesLoad(srcs) {
  const out = [];
  for (const src of [...new Set(srcs)]) {
    const name = src.split('/').pop();
    try {
      const res = await fetch(src, { redirect: 'follow', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'colorstackumn-scripts/1.0' } });
      const type = res.headers.get('content-type') ?? '';
      await res.arrayBuffer().catch(() => {});
      const ok = res.ok && type.startsWith('image/');
      out.push({ ok, label: ok ? `image loads: ${name}` : `image does not load: ${name} (${res.status} ${type || 'no content type'})` });
    } catch (err) {
      out.push({ ok: false, label: `image does not load: ${name} (${err?.name ?? 'error'})` });
    }
  }
  return out;
}

function printLinks(links) {
  console.log(`Links (${links.length}):`);
  const external = new Map();
  let mailto = 0;
  let relativeCount = 0;
  for (const l of links) {
    if (l.kind === 'site') {
      const content = l.url.searchParams.get('utm_content');
      const note = l.exempt === 'browser' ? '  (view in browser)' : l.exempt === 'unsubscribe' ? '  (unsubscribe)' : '';
      console.log(`  ${l.url.pathname}${content ? `  utm_content=${content}` : ''}${note}`);
    } else if (l.kind === 'unsubscribe') {
      console.log('  (unsubscribe placeholder)');
    } else if (l.kind === 'external') {
      // Host only: an external path could name a person (a member's profile link).
      const host = l.url.hostname.toLowerCase();
      external.set(host, (external.get(host) ?? 0) + 1);
    } else if (l.kind === 'mailto') {
      mailto++;
    } else if (l.kind === 'relative') {
      relativeCount++;
    }
  }
  for (const [host, count] of external) console.log(`  external: ${host} x${count}`);
  if (mailto) console.log(`  mailto: x${mailto}`);
  if (relativeCount) console.log(`  relative (broken in email): x${relativeCount}`);
}

/** Warns when the From domain is not verified in Resend. Never fails the run. */
async function checkDomain(fromEmail) {
  const domain = fromEmail.trim().split('@')[1]?.toLowerCase();
  const res = await resend('/domains');
  if (!res.ok) return console.log(`  WARN could not check sending domains (${resendError(res)})`);
  const match = (Array.isArray(res.data?.data) ? res.data.data : []).find((d) => String(d?.name).toLowerCase() === domain);
  if (match?.status === 'verified') console.log(`  PASS sending domain ${domain} is verified in Resend`);
  else console.log(`  WARN sending domain ${domain} is ${match ? `"${match.status}"` : 'not added'} in Resend; sends from it will fail or land in spam (DMARC p=quarantine)`);
}

const fromHeader = (meta) => `${meta.fromName.trim()} <${meta.fromEmail.trim()}>`;

async function createDraft(issue, vars) {
  const { meta, html, text } = issue;
  const res = await resend('/broadcasts', {
    method: 'POST',
    body: {
      segment_id: vars.RESEND_SEGMENT_ID,
      from: fromHeader(meta),
      subject: meta.subject,
      reply_to: meta.replyTo,
      html,
      text,
      name: `Chapter Notes ${ISSUE}`,
      send: false,
    },
  });
  if (!res.ok || !res.data?.id) fail(`Creating the draft failed: ${resendError(res)}`);
  console.log(`Draft broadcast created: ${res.data.id} (not sent)`);
  console.log('Open Resend → Broadcasts to test and send.');
}

async function sendTest(issue, vars) {
  const { meta, html, text } = issue;
  const raw = String(vars.NEWSLETTER_TEST_TO ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const testTo = [...new Set(raw)];
  if (!testTo.length) fail('NEWSLETTER_TEST_TO (comma-separated) must be set in web/.dev.vars.');
  const invalid = testTo.filter((e) => !EMAIL_SHAPE.test(e)).length;
  if (invalid) fail(`NEWSLETTER_TEST_TO has ${invalid} invalid address(es).`);
  if (testTo.length > MAX_TEST_CONTACTS) fail(`NEWSLETTER_TEST_TO has ${testTo.length} addresses; the limit is ${MAX_TEST_CONTACTS}.`);

  const { segment, created } = await findOrCreateSegment(TEST_SEGMENT);
  if (segment.id === vars.RESEND_SEGMENT_ID) fail(`"${TEST_SEGMENT}" is the RESEND_SEGMENT_ID segment. Refusing.`);
  console.log(`Test segment "${TEST_SEGMENT}" ${segment.id}${created ? ' (created)' : ''}`);

  const guard = (contacts, when) => {
    if (contacts.length > MAX_TEST_CONTACTS) fail(`Test segment holds ${contacts.length} contacts ${when} (limit ${MAX_TEST_CONTACTS}). Refusing, so real members are never mailed.`);
    const others = contacts.filter((c) => !testTo.includes(String(c?.email ?? '').toLowerCase())).length;
    if (others) fail(`Test segment holds ${others} contact(s) not in NEWSLETTER_TEST_TO ${when}. Remove them in Resend, then re-run.`);
  };
  const before = await listSegmentContacts(segment.id);
  guard(before, 'before setup');
  const inSegment = new Set(before.map((c) => String(c?.email ?? '').toLowerCase()));

  // Look every address up first, so a refusal happens before anything changes.
  const lookups = [];
  for (const email of testTo) {
    const { res, status, contact } = await getContact(email);
    if (status !== 404 && !contact) fail(`Looking up a test contact failed: ${resendError(res)}`);
    lookups.push({ email, contact: status === 404 ? null : contact });
  }
  // Never resubscribe: an unsubscribe is the person's choice, even on a test address.
  const unsubscribed = lookups.filter((l) => l.contact && l.contact.unsubscribed !== false).length;
  if (unsubscribed) {
    fail(unsubscribed === 1
      ? '1 test address is unsubscribed in Resend; resubscribe it from the Resend dashboard if you mean to.'
      : `${unsubscribed} test addresses are unsubscribed in Resend; resubscribe them from the Resend dashboard if you mean to.`);
  }

  for (const { email, contact } of lookups) {
    if (!contact) {
      const made = await resend('/contacts', { method: 'POST', body: { email, unsubscribed: false, segments: [{ id: segment.id }] } });
      if (!made.ok) fail(`Creating a test contact failed: ${resendError(made)}`);
      // Always add explicitly: Resend may ignore `segments` on create.
      const added = await addToSegment(made.data?.id || email, segment.id);
      if (!added.ok) fail(`Adding a test contact to the segment failed: ${resendError(added)}`);
      continue;
    }
    if (!inSegment.has(email)) {
      const added = await addToSegment(contact.id ?? email, segment.id);
      if (!added.ok) fail(`Adding a test contact to the segment failed: ${resendError(added)}`);
    }
  }

  const after = await listSegmentContacts(segment.id);
  guard(after, 'after setup');
  const { subscribed } = countContacts(after);
  if (!subscribed) fail('The test segment has no subscribed contacts; nothing to send.');

  const res = await resend('/broadcasts', {
    method: 'POST',
    body: {
      segment_id: segment.id,
      from: fromHeader(meta),
      subject: meta.subject,
      reply_to: meta.replyTo,
      html,
      text,
      name: `Chapter Notes ${ISSUE} (test ${new Date().toISOString()})`,
      send: true,
    },
  });
  if (!res.ok || !res.data?.id) fail(`Sending the test failed: ${resendError(res)}`);
  console.log(`Test broadcast sent: ${res.data.id} to ${subscribed} recipient(s).`);
}

async function main() {
  const vars = readDevVars();
  const issue = loadIssue();
  const { meta } = issue;

  console.log(MODE === 'draft' ? 'Mode: DRAFT (creates an unsent broadcast)' : MODE === 'test' ? 'Mode: TEST (sends to the test segment)' : 'Mode: dry run (nothing is written)');
  console.log(`Issue: ${ISSUE}`);
  console.log(`Subject: ${meta.subject}`);
  if (meta.preheader) console.log(`Preheader: ${meta.preheader}`);
  console.log(`From: ${fromHeader(meta)}`);
  console.log(`Reply-To: ${meta.replyTo}`);

  const { results, links, size, httpImages, imageSrcs } = runChecks(issue);
  console.log(`HTML size: ${(size / 1024).toFixed(1)} KB`);
  printLinks(links);
  console.log('Checks:');
  for (const r of results) console.log(`  ${r.level.toUpperCase()} ${r.label}`);
  const loads = await checkImagesLoad(imageSrcs);
  for (const r of loads) console.log(`  ${r.ok ? 'PASS' : 'FAIL'} ${r.label}`);
  const failures = results.filter((r) => r.level === 'fail').length + loads.filter((r) => !r.ok).length;
  const warnings = results.filter((r) => r.level === 'warn').length;

  if (hasResendKey()) {
    console.log('Resend:');
    await checkDomain(meta.fromEmail);
    if (vars.RESEND_SEGMENT_ID) {
      try {
        const { total, subscribed } = countContacts(await listSegmentContacts(vars.RESEND_SEGMENT_ID));
        console.log(`  RESEND_SEGMENT_ID segment: ${total} contact(s), ${subscribed} subscribed`);
      } catch (err) {
        console.log(`  WARN ${redact(err.message).slice(0, 200)}`);
      }
    } else {
      console.log('  RESEND_SEGMENT_ID is not set in web/.dev.vars.');
    }
  } else {
    console.log('Resend checks skipped: RESEND_API_KEY is not set in web/.dev.vars.');
  }

  console.log(`Result: ${failures} failure(s), ${warnings} warning(s).`);
  if (failures) fail(MODE === 'dry' ? 'Fix the failures before --draft or --test.' : `Refusing --${MODE}: fix the failures first.`);
  if (MODE === 'dry') {
    console.log('Dry run: nothing written. --draft creates the broadcast; --test sends it to the test segment.');
    return;
  }

  if (!hasResendKey()) fail(`--${MODE} needs RESEND_API_KEY (Full access) in web/.dev.vars.`);
  if (MODE === 'draft') {
    if (httpImages) fail('Refusing --draft: images load over http. Rebuild with https image URLs.');
    const offSite = imageSrcs.filter((src) => { try { return !isSiteHost(new URL(src).hostname); } catch { return true; } });
    if (offSite.length) fail(`Refusing --draft: ${offSite.length} image(s) load from a test host, not ${SITE_HOST}. Rebuild without --asset-base.`);
    if (!vars.RESEND_SEGMENT_ID) fail('--draft needs RESEND_SEGMENT_ID in web/.dev.vars.');
    await createDraft(issue, vars);
  } else {
    await sendTest(issue, vars);
  }
}

main().catch((err) => {
  console.error(redact(err?.message ?? err));
  process.exit(1);
});
