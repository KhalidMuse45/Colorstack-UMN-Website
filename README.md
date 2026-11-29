# ColorStack UMN

Website for the University of Minnesota chapter of ColorStack, built with Next.js, React, and TypeScript.

## Get started

Install Node.js 22.12+ and Git. On Windows, use **Git Bash** so the lint script works.

```bash
git clone https://github.com/KhalidMuse45/Colorstack-UMN-Website.git colorstack-umn
cd colorstack-umn/web
npm ci
npm run dev -- --port 3399
```

Open **http://localhost:3399**. Changes reload automatically. No environment variables, API keys, or CMS account are needed.

For an existing clone, commit or stash your work, switch to `main`, and run `git pull --ff-only`. Then run `npm ci` and the development command from `web/`.

## Where to work

The app lives in **`web/`**. Run all npm commands there.

| Path | What to edit |
| --- | --- |
| `web/app/` | Pages, layout, and global styles |
| `web/components/` | UI and animations |
| `web/content/landing.ts` | Homepage copy, links, and chapter content |
| `web/lib/` | Shared helpers and design tokens |
| `web/images/` | Website image sources (pre-built and served from the Cloudflare CDN) |

## Commands

Run from `web/`:

| Command | Purpose |
| --- | --- |
| `npm run dev -- --port 3399` | Local development |
| `npm run lint` | ESLint and current design guardrails |
| `npm run build` | Typecheck and export the site to `web/out/` |
| `npm run images:build` | Generate responsive AVIF/WebP files after adding or changing photos |
| `npm run deploy` | Build images, upload changed files to R2, build, and deploy to Cloudflare Pages |

Use the development command locally. The build fetches Google Fonts, so it needs internet access.

Keep original website photos in `web/images/` (not committed), then run `npm run deploy`. That regenerates the responsive AVIF/WebP files, uploads only what changed to the R2 bucket (`colorstackumn-assets`), and ships `web/out/` to Cloudflare Pages. Images are served from `https://cdn.colorstackumn.org`. Use `ResponsiveImage` for page images so the CDN serves the right size. Chapter photography sources and credits are recorded in `web/SOURCES.json`.

Deploys need Cloudflare auth: run `npx wrangler login` once, or set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## Join signups

The membership application (one form, shown on `/join-form` and in the Join tab of `/apply`) posts to `/api/join`, a Pages Function that accepts `@umn.edu` addresses only and stores each signup in the `JOIN_SUBMISSIONS` KV namespace (one key per email; a repeat email changes nothing). KV is the record of truth. Each new signup is also copied into the Airtable **Mailing List** base, table `Signups` (when `AIRTABLE_API_KEY` is set); if that copy fails, the signup is still saved. `node web/scripts/sync-signups.mjs` (dry run) and `--write` re-copy KV into Airtable at any time. The binding lives in `web/wrangler.toml`, which is the source of truth for the Pages project's functions and is applied on deploy.

Two optional secrets turn on an email safety net so no signup is lost silently:

| Secret | Purpose | Default |
| --- | --- | --- |
| `RESEND_API_KEY` | Sends a notification email per signup. Without it, signups are still stored and no email is sent. | — |
| `SIGNUP_NOTIFY_TO` | Notification recipient. | `colorstk@umn.edu` |
| `SIGNUP_NOTIFY_FROM` | Notification sender (must be a Resend-verified sender). | `Chapter Notes <onboarding@resend.dev>` |

Set them for the Pages project:

```bash
npx wrangler pages secret put RESEND_API_KEY --project-name colorstackumn
```

Read stored signups with `npx wrangler kv key list --binding JOIN_SUBMISSIONS` (add `--remote`), then `npx wrangler kv key get`.

## Applications and tracking

The application page lives at `/apply` (static export writes `out/apply.html`): the intern application (and the board application, when open) posts to `/api/apply`, a Pages Function that writes one row per submission to Airtable. The Join tab is the membership application described above. The board section on `/join-form`, the nav pill, and the hero CTA all switch between open and closed from two toggles.

### Airtable setup

Two bases, one per form, never mixed: intern applications go to the **Spring 2027 Intern Applications** base (`AIRTABLE_BASE_ID`), and membership signups go to the **Mailing List** base (`app3FyCuGtYPVRFE5`, table `Signups`, set in `airtableDefaults` in `web/content/apply.ts`; override with `AIRTABLE_JOIN_BASE_ID` / `AIRTABLE_JOIN_TABLE`). One token covers both.

1. Create a personal access token in Airtable with `data.records:write` (and read) on both bases. Set the secrets (`AIRTABLE_BASE_ID` is the intern base):

   ```bash
   npx wrangler pages secret put AIRTABLE_API_KEY --project-name colorstackumn
   npx wrangler pages secret put AIRTABLE_BASE_ID --project-name colorstackumn
   ```

2. Optional intern-base table overrides: `AIRTABLE_TABLE_BOARD` and `AIRTABLE_TABLE_INTERN` (defaults: `Board Applications` and `Intern Applications`, set in `web/content/apply.ts`).

3. Match columns. `web/content/apply.ts` is the single source of truth: every field's `airtable` value names the Airtable column it lands in. Create those columns in your base (text columns work for everything; multi-select chips are stored as comma-joined text), plus the attribution columns from `trackingColumns` (`Source`, `UTM Medium`, `UTM Campaign`, `Referrer Domain`, `Visit ID`, `First Seen At`). Set any to `''` to skip it. A missing column makes Airtable reject the write, and the form shows its fallback message.

4. Flip `APPLY_OPEN` / `BOARD_OPEN` in `web/content/apply.ts` to open or close applications everywhere at once.

Without the secrets, `/api/apply` answers 503 and the forms show the email fallback instead of failing silently.

### Tracking, with the leaks designed out

What is collected, all first-party: a share tag (`?ref=khalid`) or UTM values, allowlist-scrubbed; the referring site's **hostname only** (never a full URL, never the path or query); a random per-browser visit id in `localStorage` (90 days); and the page pathname (never the query string). Nothing else: no IP addresses, no user agents, no device details, no request headers are read or stored anywhere.

Both sides enforce it. `web/lib/tracking.ts` scrubs on the client, and `functions/api/apply.ts` and `functions/api/track.ts` re-validate every value server-side, so a modified client cannot slip a full URL or an arbitrary string into Airtable or KV. The `?ref=` tag pattern (`^[a-z0-9._-]{1,60}$`) rejects URLs, spaces, and script content outright.

Attribution is first-touch: the tag from the first landing is kept in `localStorage` for 90 days, so someone who clicks a shared link and applies a week later still carries the original tag. After submitting, the success note offers a share link carrying a `?ref` tag of the applicant's first name, so shares of shares stay attributable.

Funnel events (`view`, `start`, `submit`, `success`) post to `/api/track` and are stored in the existing `JOIN_SUBMISSIONS` KV under `track:` keys. Views dedupe to one row per visit per day; other events keep a row each:

```bash
npx wrangler kv key list --binding JOIN_SUBMISSIONS --remote --prefix track:
```

Opt out: add `?notrack` to a link (remembered per browser), or browse with Do Not Track. The `/apply` page discloses all of this in its privacy note.

## Contribute and deploy

Create a branch, make your changes, run lint and build, then open a PR into `main`. See [CONTRIBUTING.md](CONTRIBUTING.md).

GitHub Actions checks the app; `web/out/` is deployed to Cloudflare Pages. Images are served from the Cloudflare R2 CDN at `cdn.colorstackumn.org`. The site lives at [colorstackumn.org](https://colorstackumn.org).

## License

Copyright 2025 ColorStack, University of Minnesota Chapter. All rights reserved.
