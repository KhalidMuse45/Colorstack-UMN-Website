/**
 * Copy, fields, and Airtable wiring for the application page (`/apply`).
 *
 * One page, two forms: the general application and the board application.
 * Both post to `/api/apply`, a Cloudflare Pages Function that writes the
 * submission to Airtable (`web/functions/api/apply.ts`).
 *
 * This file is the single source of truth for both the React forms and the
 * Pages Function, so it must stay dependency-free: no React, no `@/` imports,
 * and no em dashes in the copy (guardrails).
 *
 * When you edit your Airtable form, update the `airtable` column names here
 * to match the real column names in your base. See the "Applications and
 * tracking" section of the README for the full setup.
 */

/** Route of the application page. Static export writes it as `out/apply.html`. */
export const APPLY_PATH = '/apply';

/** Where the forms post. A Pages Function in `web/functions/api/apply.ts`. */
export const APPLY_ENDPOINT = '/api/apply';

/**
 * Master switches. Flip these to close applications everywhere at once:
 * the nav pill, the hero CTA, the board section on /join-form, and the
 * apply page itself.
 */
export const APPLY_OPEN = true;
export const BOARD_OPEN = true;

export type ApplyFieldType = 'text' | 'email' | 'chips-single' | 'chips-multi' | 'select' | 'textarea';

export type ApplyField = {
  /** Payload key. Must be unique within its form. */
  name: string;
  /** Airtable column name the value lands in. */
  airtable: string;
  label: string;
  type: ApplyFieldType;
  /** For chips and select fields. */
  options?: string[];
  placeholder?: string;
  required?: boolean;
  /** Hard cap, characters. The API re-caps server-side too. */
  max: number;
  /** HTML autocomplete hint for text and email fields. */
  autocomplete?: string;
  /** Extra context under the label. */
  hint?: string;
};

/** 01 / General application. Any member, any year. */
export const applyFields: ApplyField[] = [
  { name: 'name', airtable: 'Name', label: 'Full name', type: 'text', placeholder: 'First and last name', required: true, max: 120, autocomplete: 'name' },
  { name: 'email', airtable: 'Email', label: 'UMN email', type: 'email', placeholder: 'x500@umn.edu', required: true, max: 200, autocomplete: 'email' },
  { name: 'year', airtable: 'Year', label: 'Year', type: 'chips-single', options: ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Grad'], max: 20 },
  { name: 'major', airtable: 'Major', label: 'Major', type: 'text', placeholder: 'Computer Science, Data Science, MIS…', max: 120 },
  { name: 'pronouns', airtable: 'Pronouns', label: 'Pronouns', type: 'text', placeholder: 'Optional, never required', max: 60, autocomplete: 'off', hint: 'Optional. Share only what you are comfortable with.' },
  { name: 'interests', airtable: 'Interests', label: 'What pulls you in?', type: 'chips-multi', options: ['Workshops', 'Leadership', 'Community', 'Professional Development'], max: 200 },
  { name: 'linkedin', airtable: 'LinkedIn', label: 'LinkedIn', type: 'text', placeholder: 'Optional, if you have one', max: 200, autocomplete: 'url', hint: 'Optional. Helps us find you for opportunities.' },
  { name: 'why', airtable: 'Why ColorStack', label: 'Why ColorStack UMN?', type: 'textarea', placeholder: 'A couple of sentences is plenty.', required: true, max: 2000 },
];

/** 02 / Board application. For the members who want to run the chapter. */
export const boardFields: ApplyField[] = [
  { name: 'name', airtable: 'Name', label: 'Full name', type: 'text', placeholder: 'First and last name', required: true, max: 120, autocomplete: 'name' },
  { name: 'email', airtable: 'Email', label: 'UMN email', type: 'email', placeholder: 'x500@umn.edu', required: true, max: 200, autocomplete: 'email' },
  { name: 'role', airtable: 'Role', label: 'The seat you want', type: 'chips-single', required: true, options: ['President / VP', 'Treasurer / Secretary', 'Events', 'Outreach & PR', 'Academic & Prof. Dev.'], max: 40 },
  { name: 'experience', airtable: 'Experience', label: 'What you would bring', type: 'textarea', placeholder: 'Past roles, clubs, projects, anything that shaped you.', required: true, max: 2000 },
  { name: 'ideas', airtable: 'Ideas', label: 'One idea for the chapter', type: 'textarea', placeholder: 'Big or small, we read everything.', max: 2000 },
  { name: 'commitment', airtable: 'Commitment', label: 'Time you can give', type: 'select', options: ['Under an hour a week', '1 to 2 hours a week', '3+ hours a week'], max: 40 },
];

/**
 * Attribution columns attached to every submission. These map the privacy
 * scrubbers in `web/lib/tracking.ts` to Airtable columns. Set any to '' to
 * skip that column. Create matching text columns in your base first, or the
 * Airtable API will reject the write.
 */
export const trackingColumns = {
  /** First-touch share tag: ?ref=khalid, or utm_source when no ref. */
  source: 'Source',
  utmMedium: 'UTM Medium',
  utmCampaign: 'UTM Campaign',
  /** Referrer hostname only, e.g. instagram.com. Never a full URL. */
  referrer: 'Referrer Domain',
  /** Random per-browser id from localStorage. Not tied to a person. */
  visitId: 'Visit ID',
  firstSeenAt: 'First Seen At',
} as const;

/** Airtable tables. Override with secrets: AIRTABLE_TABLE_APPLY / _BOARD. */
export const airtableDefaults = {
  tableApply: 'Applications',
  tableBoard: 'Board Applications',
} as const;

export const applyHero = {
  eyebrow: 'ColorStack UMN · Applications',
  headline: 'Bring what you have.',
  body: "One page, two ways in. Join the chapter, or put your name on a board seat. Either way, there's a place here for you.",
  links: [
    { label: 'General application', href: '#apply-general' },
    { label: 'Board application', href: '#board-apply' },
  ] as { label: string; href: string }[],
  caption: 'Applications are read by people, not screens.',
};

export const applyForm = {
  eyebrow: '01 / General application · About five minutes',
  title: 'Tell us who you are.',
  body: "This is the one that makes you a member. Short answers, honest words. There's no wrong one.",
  perks: ['Any major, any year, any background', 'Answers read by the board, not a filter', 'You will hear back either way'],
  submit: 'Send application',
  submitting: 'Sending…',
  sign: 'we cannot wait to meet you!',
  error: "Something went wrong on our end. Try again, or email us and we'll take it from there.",
};

export const applySuccess = {
  eyebrow: 'Application · Submitted',
  headline: "That's a wrap.",
  noteEyebrow: "You're in the pile",
  title: 'Application received.',
  noteBody: 'The board reads every application. Watch your UMN inbox for next steps.',
  rows: [
    { label: 'Next up', value: 'A reply from the board', icon: 'mail-check' as const },
    { label: 'Meanwhile', value: '@colorstackumn', icon: 'instagram' as const },
  ],
  back: 'Back to ColorStack UMN',
  shareLabel: 'Share with a friend',
  shareHint: 'The link carries a small tag so we know you sent them.',
};

export const boardForm = {
  eyebrow: '02 / Board application',
  title: 'Want to help run the chapter?',
  body: "Board seats open when we need hands. Tell us where you would sit, what you would bring, and one idea you have been sitting on.",
  roles: [
    'President / VP: set the direction',
    'Treasurer / Secretary: budgets, notes, logistics',
    'Events: meetings, socials, workshops',
    'Outreach & PR: campus, Twin Cities, Instagram',
    'Academic & Prof. Dev.: recruiters, alumni, interview prep',
  ],
  submit: 'Apply for the board',
  submitting: 'Sending…',
  sign: 'your name could go here!',
  error: "Something went wrong on our end. Try again, or email us and we'll take it from there.",
};

export const applySteps = {
  eyebrow: '03 / What happens next',
  title: 'After you hit send.',
  steps: [
    { title: 'We read it', body: 'Every application gets read by a person on the board. No keywords, no filters.', note: 'yes, really', icon: 'newspaper' as const },
    { title: 'You hear back', body: 'A reply lands in your UMN inbox once applications close. Check it, including the spam folder.', note: 'watch your inbox', icon: 'mail-check' as const },
    { title: 'Come through', body: 'Accepted or not, pull up to the next event. The room is better with you in it.', note: "we'll save you a seat", icon: 'party' as const },
  ],
};

export const privacyNote = {
  eyebrow: 'A note on privacy',
  title: 'What we track, and what we never see.',
  body: 'To know what is working, we note how you found this page: the site or share tag that brought you here, and a random tag for your browser. No full URLs, no IP addresses, no device details, and never anything from your application itself beyond what you type above. Add ?notrack to any link to opt out, or clear this site from your browser storage to reset.',
};
