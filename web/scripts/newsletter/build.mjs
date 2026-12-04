/**
 * Build one Chapter Notes issue from emails/chapter-notes/<issue>/email.html.
 *
 * Run from web/:
 *   node scripts/newsletter/build.mjs --issue 2026-12
 *   node scripts/newsletter/build.mjs --issue 2026-12 --asset-base https://preview.example.pages.dev
 *   add --out <dir> to write the two dist files somewhere else (a scratch render copy)
 *
 * Steps:
 *   1. drop the source's own comments, fill {{em.*}} colors from emailTokens in
 *      lib/tokens.ts, {{meta.*}} from meta.json and {{assetBase}} from the flag;
 *   2. inline the plain <style> with juice; the data-embed blocks (phone layout,
 *      dark mode, client hacks) stay in <head> untouched;
 *   3. write dist/email.html (for Resend: keeps {{{RESEND_UNSUBSCRIBE_URL}}})
 *      and dist/web.html (no preheader, no Unsubscribe or View in browser link,
 *      utm_source=newsletter_web);
 *   4. copy web.html to public/newsletter/issues/<issue>/index.html. That copy is
 *      always built with the default asset base, whatever --asset-base says.
 *
 * Fails (exit 1) on a [PLACEHOLDER] left in the html or text, an unknown token,
 * an image without width/height/alt, or dist/email.html over 90 KB (Gmail clips
 * messages at about 102 KB).
 *
 * Calls no API and reads no secrets.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import juice from 'juice';

const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_ASSET_BASE = 'https://colorstackumn.org';
const MAX_EMAIL_BYTES = 90 * 1024;
const UNSUBSCRIBE = '{{{RESEND_UNSUBSCRIBE_URL}}}';

function fail(message) {
  console.error(`build: ${message}`);
  process.exit(1);
}

// ── Flags ────────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const out = { issue: '', assetBase: DEFAULT_ASSET_BASE, out: '' };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (flag === '--issue') out.issue = value() ?? '';
    else if (flag === '--asset-base') out.assetBase = value() ?? '';
    else if (flag === '--out') out.out = value() ?? '';
    else fail(`unknown flag ${argv[i]}. Use --issue YYYY-MM [--asset-base URL] [--out DIR].`);
  }
  if (!/^\d{4}-\d{2}$/.test(out.issue)) fail('--issue must look like 2026-12.');
  out.assetBase = out.assetBase.replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s"'<>]+$/.test(out.assetBase)) fail('--asset-base must be an http(s) URL.');
  return out;
}

// ── Tokens ───────────────────────────────────────────────────────────────
// Node 22.16 cannot import .ts without a flag, so read the `emailTokens`
// object literal out of lib/tokens.ts and evaluate just that literal.
function loadEmailTokens() {
  const src = readFileSync(join(WEB_ROOT, 'lib', 'tokens.ts'), 'utf8');
  const at = src.indexOf('export const emailTokens');
  if (at < 0) fail('lib/tokens.ts has no `export const emailTokens`.');
  const open = src.indexOf('{', at);
  let depth = 0;
  let quote = '';
  let close = -1;
  for (let i = open; i < src.length && close < 0; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '/' && src[i + 1] === '*') {
      i = src.indexOf('*/', i + 2) + 1;
    } else if (c === '/' && src[i + 1] === '/') {
      i = src.indexOf('\n', i);
    } else if (c === "'" || c === '"' || c === '`') {
      quote = c;
    } else if (c === '{') {
      depth++;
    } else if (c === '}' && --depth === 0) {
      close = i;
    }
  }
  if (close < 0) fail('could not find the end of emailTokens in lib/tokens.ts.');
  const tokens = vm.runInNewContext(`(${src.slice(open, close + 1)})`, {}, { timeout: 1000 });
  for (const group of ['light', 'dark', 'fixed']) {
    if (!tokens[group] || typeof tokens[group] !== 'object') fail(`emailTokens.${group} is missing.`);
  }
  return tokens;
}

// ── Helpers ──────────────────────────────────────────────────────────────
const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/** Remove `<!-- cn:name -->…<!-- /cn:name -->` regions, or just their markers. */
function region(html, name, keep, { required }) {
  const re = new RegExp(`<!-- cn:${name} -->([\\s\\S]*?)<!-- /cn:${name} -->`, 'g');
  const count = (html.match(re) || []).length;
  if (required && count === 0) fail(`email.html has no <!-- cn:${name} --> region.`);
  return html.replace(re, keep ? '$1' : '');
}

/** `[DATE]`, `[NAME]` and the like, outside comments and <style>. */
function findBracketPlaceholders(text) {
  const visible = text.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  return [...new Set(visible.match(/\[[^\]\n<>]{1,60}\]/g) || [])];
}

function checkImages(html, assetBase) {
  const problems = [];
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const src = (tag.match(/\bsrc="([^"]*)"/) || [])[1] || '';
    const name = src.split('/').pop() || tag.slice(0, 40);
    for (const attr of ['width', 'height']) {
      if (!new RegExp(`\\s${attr}="\\d+"`).test(tag)) problems.push(`${name}: ${attr} must be a number of pixels`);
    }
    // alt="" is allowed: it marks a decorative image (the logo mark sits next
    // to the "ColorStack UMN" text). A missing alt attribute is still an error.
    if (!/\salt="[^"]*"/.test(tag)) problems.push(`${name}: no alt`);
    if (!/display:\s*(block|none)/.test(tag)) problems.push(`${name}: no display:block`);
    if (!/border:\s*0/.test(tag)) problems.push(`${name}: no border:0`);
    if (!src.startsWith(`${assetBase}/`)) problems.push(`${name}: src is not under ${assetBase}`);
    if (!/\.png$/i.test(src)) problems.push(`${name}: not a PNG`);
  }
  if (problems.length) fail(`image problems:\n  ${problems.join('\n  ')}`);
}

// ── Build ────────────────────────────────────────────────────────────────
function render({ source, tokens, meta, assetBase }) {
  // The source's own comments (not conditional comments, not cn: markers).
  let html = source.replace(/<!--\s(?!\/?cn:)[\s\S]*?-->/g, '');

  html = html.replace(/\{\{em\.(dark\.)?([A-Za-z]+)\}\}/g, (match, dark, name) => {
    const value = dark ? tokens.dark[name] : (tokens.light[name] ?? tokens.fixed[name]);
    if (typeof value !== 'string') fail(`unknown token ${match}.`);
    return value;
  });
  html = html.replace(/\{\{meta\.([A-Za-z]+)\}\}/g, (match, key) => {
    if (typeof meta[key] !== 'string' || !meta[key].trim()) fail(`meta.json has no "${key}" for ${match}.`);
    return escapeHtml(meta[key].trim());
  });
  html = html.replaceAll('{{assetBase}}', assetBase);

  const leftover = html.split(UNSUBSCRIBE).join('').match(/\{\{[^}]*\}\}/g);
  if (leftover) fail(`unfilled placeholders: ${[...new Set(leftover)].join(', ')}`);

  html = juice(html, {
    preserveMediaQueries: true,
    removeStyleTags: false,
    // The plain block exists only to be inlined; drop what juice inlined.
    removeInlinedSelectors: true,
    // The source sets width/height attributes itself. Left on, juice turns
    // `height: auto` into height="auto" and Outlook loses the real size.
    applyWidthAttributes: false,
    applyHeightAttributes: false,
  });

  // juice writes an empty alt="" as a bare `alt`. Put the quotes back so every
  // client and sanitizer reads it as a decorative image.
  html = html.replace(/(<img\b[^>]*?\s)alt(?=[\s/>])/gi, '$1alt=""');

  // Tidy: CSS comments and indentation (no <pre> or <textarea> in an email).
  html = html.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]+/gm, '').replace(/\n{2,}/g, '\n');

  let email = region(html, 'preheader', true, { required: true });
  email = region(email, 'email-only', true, { required: true });

  let web = region(html, 'preheader', false, { required: true });
  web = region(web, 'email-only', false, { required: true });
  web = web.replaceAll('utm_source=chapter_notes', 'utm_source=newsletter_web');

  if (email.split(UNSUBSCRIBE).length !== 2) fail(`dist/email.html must contain ${UNSUBSCRIBE} exactly once.`);
  if (web.includes('RESEND_UNSUBSCRIBE_URL')) fail('web.html still has the unsubscribe link.');
  if (web.includes('View in browser')) fail('web.html still has the View in browser link.');
  if (web.includes('utm_source=chapter_notes')) fail('web.html still has utm_source=chapter_notes.');

  return { email, web };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const issueDir = join(WEB_ROOT, 'emails', 'chapter-notes', args.issue);
  const paths = {
    source: join(issueDir, 'email.html'),
    text: join(issueDir, 'email.txt'),
    meta: join(issueDir, 'meta.json'),
  };
  for (const p of Object.values(paths)) if (!existsSync(p)) fail(`missing ${relative(WEB_ROOT, p)}.`);

  const source = readFileSync(paths.source, 'utf8');
  const text = readFileSync(paths.text, 'utf8');
  let meta;
  try {
    meta = JSON.parse(readFileSync(paths.meta, 'utf8'));
  } catch (err) {
    fail(`meta.json is not valid JSON: ${err.message}`);
  }
  if (meta.issueSlug !== args.issue) fail(`meta.json issueSlug "${meta.issueSlug}" is not ${args.issue}.`);
  const tokens = loadEmailTokens();

  const textPlaceholders = findBracketPlaceholders(text);
  if (textPlaceholders.length) fail(`email.txt still has placeholders: ${textPlaceholders.join(', ')}`);
  if (!text.includes(`Unsubscribe: ${UNSUBSCRIBE}`)) fail(`email.txt needs a line "Unsubscribe: ${UNSUBSCRIBE}".`);

  const built = render({ source, tokens, meta, assetBase: args.assetBase });
  for (const [name, html] of Object.entries(built)) {
    const found = findBracketPlaceholders(html);
    if (found.length) fail(`${name}.html still has placeholders: ${found.join(', ')}`);
  }
  checkImages(built.email, args.assetBase);

  const emailBytes = Buffer.byteLength(built.email, 'utf8');
  const webBytes = Buffer.byteLength(built.web, 'utf8');
  if (emailBytes > MAX_EMAIL_BYTES) fail(`dist/email.html is ${kb(emailBytes)}, over the 90 KB limit.`);

  const outDir = args.out ? resolve(args.out) : join(issueDir, 'dist');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'email.html'), built.email);
  writeFileSync(join(outDir, 'web.html'), built.web);

  // The public archive copy always points images at production.
  const publicWeb =
    args.assetBase === DEFAULT_ASSET_BASE
      ? built.web
      : render({ source, tokens, meta, assetBase: DEFAULT_ASSET_BASE }).web;
  const publicDir = join(WEB_ROOT, 'public', 'newsletter', 'issues', args.issue);
  mkdirSync(publicDir, { recursive: true });
  const publicFile = join(publicDir, 'index.html');
  if (publicWeb === built.web) copyFileSync(join(outDir, 'web.html'), publicFile);
  else writeFileSync(publicFile, publicWeb);

  const show = (p) => relative(WEB_ROOT, p) || p;
  console.log(`Chapter Notes ${args.issue} (images from ${args.assetBase})`);
  console.log(`  ${show(join(outDir, 'email.html'))}  ${kb(emailBytes)} (limit 90 KB)`);
  console.log(`  ${show(join(outDir, 'web.html'))}  ${kb(webBytes)}`);
  console.log(`  ${show(publicFile)}  ${kb(Buffer.byteLength(publicWeb, 'utf8'))} (images from ${DEFAULT_ASSET_BASE})`);
}

main();
