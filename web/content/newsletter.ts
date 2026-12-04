/**
 * Copy for Chapter Notes, the chapter's monthly newsletter: the /newsletter
 * page (masthead, subscribe form, confirm banners, latest issue, FAQ) and the
 * /newsletter/issues archive.
 *
 * Every promise here repeats one the site already makes in ./join and
 * ./apply: about once a month, free, event invites, internship and recruiting
 * deadlines, and wins from members, sent to a UMN email. If one changes,
 * change it everywhere, and ask the board first.
 *
 * Imported by the pages and by the Pages Functions, so it stays
 * dependency-free: no React, no `@/` imports, and no em dashes (guardrails).
 */

import { applyFields } from './apply';

/** Route of the newsletter page. Static export writes it as `out/newsletter.html`. */
export const NEWSLETTER_PATH = '/newsletter';

/** Route of the archive. Static export writes it as `out/newsletter/issues.html`. */
export const NEWSLETTER_ISSUES_PATH = '/newsletter/issues';

/** Where the subscribe form posts `{ email, company }`. A Pages Function. */
export const NEWSLETTER_SUBSCRIBE_ENDPOINT = '/api/newsletter/subscribe';

/** Where the confirm button posts `{ t }`, the token from the email's link. A Pages Function. */
export const NEWSLETTER_CONFIRM_ENDPOINT = '/api/newsletter/confirm';

export type NewsletterIssue = {
  /** The month, `YYYY-MM`. Also the folder name and the `<time>` value. */
  slug: string;
  title: string;
  /** The month as readers see it. */
  date: string;
  summary: string;
  href: string;
};

/**
 * Every published issue, newest first. An issue is a static page at
 * `public/newsletter/issues/<slug>/index.html`, outside the Next routes, so
 * `href` keeps its trailing slash and the pages link to it with a plain <a>.
 */
export const newsletterIssues: NewsletterIssue[] = [
  {
    slug: '2026-12',
    title: 'Intern applications are open.',
    date: 'December 2026',
    summary: 'Spring 2027 intern applications are open. What ships with the role, and this semester’s numbers.',
    href: '/newsletter/issues/2026-12/',
  },
];

export const newsletterMeta = {
  title: 'Chapter Notes · ColorStack UMN',
  description: 'Chapter Notes is the ColorStack UMN monthly newsletter: event invites, internship and recruiting deadlines, and wins from members. Free, about once a month, to your UMN email.',
};

export const issuesMeta = {
  title: 'Issues · Chapter Notes · ColorStack UMN',
  description: 'Every issue of Chapter Notes, the ColorStack UMN monthly newsletter, newest first.',
};

/** The top of /newsletter: the nameplate, the pitch, and the way over to membership. */
export const newsletterMasthead = {
  /** Mono line above the nameplate, left. The latest issue's date sits on the right. */
  imprint: 'The monthly newsletter of ColorStack UMN',
  latestLabel: 'Latest issue',
  title: 'Chapter Notes',
  lede: 'The chapter’s monthly newsletter, in your UMN inbox.',
  body: 'About once a month, and free. Every issue has an unsubscribe link.',
  insideLabel: 'What’s inside',
  perks: ['Event invites, before they hit Instagram', 'Internship & recruiting deadlines', 'Wins from members'],
  cross: {
    label: 'Want to be a member?',
    link: 'Join the community',
    hint: 'Membership is always open. Five minutes, no deadline.',
  },
};

/**
 * The email field. The UMN rule (pattern and mismatch message) comes from the
 * membership form's `email` field in ./apply, so the two forms accept the
 * same addresses. The subscribe Function enforces its own rule too.
 */
const umnEmail = applyFields.find((f) => f.name === 'email');

export const subscribeEmailField = {
  name: 'email',
  label: 'UMN email',
  placeholder: 'x500@umn.edu',
  autocomplete: 'email',
  max: umnEmail?.max ?? 200,
  pattern: umnEmail?.pattern,
  mismatch: umnEmail?.mismatch,
};

/** The subscribe note on /newsletter (components/newsletter/SubscribeForm.tsx). */
export const subscribeForm = {
  term: 'MONTHLY · FREE',
  title: 'Get Chapter Notes.',
  description: 'Just your UMN email. We’ll send a link to confirm it’s you.',
  submit: 'Subscribe',
  submitting: 'Sending…',
  /**
   * Shown after any `{ ok: true }`, word for word, whether or not the address
   * was already on the list. Never say which.
   */
  success: {
    title: 'Check your UMN inbox.',
    body: 'We sent a link to confirm. It expires in 48 hours.',
  },
  again: 'Use a different email',
  /** Followed by the chapter inbox (`contactEmail` in lib/nav.ts) as a mailto link. */
  error: 'Something went wrong on our end. Try again, or email us at',
  sign: 'once a month, promise',
};

/**
 * The banner at the top of /newsletter for the confirmation link. The email
 * links to `/newsletter#confirm=<token>`; opening it only shows `ask`, and the
 * button is what subscribes (components/newsletter/ConfirmBanner.tsx).
 */
export const confirmBanner = {
  ask: {
    title: 'One more click.',
    body: 'Press the button to get Chapter Notes at your UMN email.',
    action: 'Yes, subscribe me',
    sending: 'Confirming…',
  },
  ok: {
    title: 'You’re subscribed to Chapter Notes.',
    body: 'The next issue comes to your UMN inbox.',
    link: 'Read the latest issue',
  },
  /** The token is missing, altered or past its 48 hours. */
  failed: {
    title: 'That link expired or didn’t work.',
    body: 'Enter your email again for a fresh one.',
    action: 'Enter your email',
  },
  /** Our side failed (Resend, a missing secret, the network). The token may still be good. */
  error: {
    title: 'We couldn’t confirm that just now.',
    body: 'Try again in a minute. Still stuck? Email colorstk@umn.edu and we’ll add you.',
    action: 'Try again',
  },
};

/** 01 / The latest issue, on /newsletter. */
export const latestIssue = {
  eyebrow: '01 / Latest issue',
  title: 'Read one first.',
  body: 'Every issue lives here after it goes out, so you can see what you’re signing up for.',
  read: 'Read the issue',
  all: 'See all issues',
};

/** 02 / Good questions. The first two answers are the ones /join-form gives, word for word. */
export const newsletterFaq = {
  eyebrow: '02 / Good questions',
  title: 'Before you subscribe.',
  scribble: 'ask us anything, really',
  items: [
    { q: 'How often will you email me?', a: 'About once a month for Chapter Notes, plus the occasional event reminder. Nothing else.' },
    { q: 'Does it cost anything?', a: 'Nothing. Membership and Chapter Notes are both free.' },
    { q: 'How do I unsubscribe?', a: 'Every issue has an unsubscribe link. Use it whenever you like.' },
    { q: 'Does subscribing make me a member?', a: 'No, this is just the newsletter. Membership is its own short form: five minutes, no interview, no deadline.' },
  ],
};

/** /newsletter/issues. */
export const issuesArchive = {
  back: 'Chapter Notes',
  imprint: 'Chapter Notes · The archive',
  count: (n: number) => (n === 1 ? '1 issue' : `${n} issues`),
  title: 'Every issue.',
  body: 'Every issue of Chapter Notes, newest first. About once a month, free, and sent to your UMN email.',
  read: 'Read the issue',
  cta: {
    title: 'Get the next one.',
    body: 'About once a month, straight to your UMN inbox. Every issue has an unsubscribe link.',
    link: 'Subscribe',
  },
};
