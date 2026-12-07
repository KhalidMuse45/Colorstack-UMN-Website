/**
 * Copy, fields, and Airtable wiring for the application page (`/apply`).
 *
 * One page, two tabs: the Spring 2027 intern application (posts to
 * `/api/apply`, `web/functions/api/apply.ts`) and the membership application
 * (the Join tab, shared with /join-form, posts to `/api/join`). The board
 * application fields stay here for when board applications reopen; /apply
 * does not render a board form today.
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
 * Master switches. `APPLY_OPEN && INTERN_OPEN` drives the "Apply Now" nav
 * pill, the home hero's second CTA and the apply band on /join-form
 * (`applyCta` in lib/nav.ts). `BOARD_OPEN` is kept for the board form, which
 * /apply does not render today.
 */
export const APPLY_OPEN = true;
export const BOARD_OPEN = true;

/**
 * Master switch for the Spring 2027 intern interest form (the Intern tab on
 * /apply). Closed (false): the Intern tab stays, badged CLOSED, and shows the
 * Chapter Notes subscribe note (`internClosed`) instead of the form; the left
 * column shows `internClosedHero`; /api/apply refuses intern submissions; and
 * the "Apply Now" pill, the home hero's second CTA and the /join-form apply
 * band switch off (`applyCta` in lib/nav.ts).
 */
export const INTERN_OPEN = false;

export type ApplyFieldType = 'text' | 'email' | 'chips-single' | 'chips-multi' | 'select' | 'textarea' | 'checkbox';

export type ApplyField = {
  /** Payload key. Must be unique within its form. */
  name: string;
  /** Airtable column name the value lands in. Omit to validate a field without giving it a column of its own. */
  airtable?: string;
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
  /** HTML pattern for text and email inputs. The API enforces its own rule too. */
  pattern?: string;
  /** Browser hint shown when the value misses `pattern`. */
  mismatch?: string;
  /** Checkbox fields: starts ticked. */
  defaultChecked?: boolean;
};

/** 01 / Membership application. Become a member, any year, any background. */
export const applyFields: ApplyField[] = [
  { name: 'name', airtable: 'Name', label: 'Full name', type: 'text', placeholder: 'First and last name', required: true, max: 120, autocomplete: 'name' },
  { name: 'email', airtable: 'Email', label: 'UMN email', type: 'email', placeholder: 'x500@umn.edu', required: true, max: 200, autocomplete: 'email', pattern: '.+@[uU][mM][nN][.][eE][dD][uU]', mismatch: 'Use your UMN email address, like x500@umn.edu.' },
  { name: 'year', airtable: 'Year', label: 'Year', type: 'chips-single', options: ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Grad'], max: 20 },
  { name: 'major', airtable: 'Major', label: 'Major', type: 'text', placeholder: 'Computer Science, Data Science, MIS…', max: 120 },
  { name: 'pronouns', airtable: 'Pronouns', label: 'Pronouns', type: 'text', placeholder: 'Optional, never required', max: 60, autocomplete: 'off', hint: 'Optional. Share only what you are comfortable with.' },
  { name: 'interests', airtable: 'Interests', label: 'What pulls you in?', type: 'chips-multi', options: ['Workshops', 'Leadership', 'Community', 'Professional Development'], max: 200 },
  { name: 'linkedin', airtable: 'LinkedIn', label: 'LinkedIn', type: 'text', placeholder: 'Optional, if you have one', max: 200, autocomplete: 'url', hint: 'Optional. Helps us find you for opportunities.' },
  { name: 'why', airtable: 'Why ColorStack', label: 'Why ColorStack UMN?', type: 'textarea', placeholder: 'Optional. A sentence or two is plenty.', max: 300, hint: 'Optional, up to 300 characters.' },
  { name: 'newsletter', airtable: 'Newsletter', label: 'Send me Chapter Notes, our monthly newsletter.', type: 'checkbox', max: 3, defaultChecked: true },
];

/** 02 / Board applications. For the members who want to run the chapter. */
export const boardFields: ApplyField[] = [
  { name: 'name', airtable: 'Name', label: 'Full name', type: 'text', placeholder: 'First and last name', required: true, max: 120, autocomplete: 'name' },
  { name: 'email', airtable: 'Email', label: 'UMN email', type: 'email', placeholder: 'x500@umn.edu', required: true, max: 200, autocomplete: 'email' },
  { name: 'role', airtable: 'Role', label: 'The seat you want', type: 'chips-single', required: true, options: ['President / VP', 'Treasurer / Secretary', 'Events', 'Outreach & PR', 'Academic & Prof. Dev.'], max: 40 },
  { name: 'experience', airtable: 'Experience', label: 'What you would bring', type: 'textarea', placeholder: 'Past roles, clubs, projects, anything that shaped you.', required: true, max: 2000 },
  { name: 'ideas', airtable: 'Ideas', label: 'One idea for the chapter', type: 'textarea', placeholder: 'Big or small, we read everything.', max: 2000 },
  { name: 'commitment', airtable: 'Commitment', label: 'Time you can give', type: 'select', options: ['Under an hour a week', '1 to 2 hours a week', '3+ hours a week'], max: 40 },
];

/**
 * 03 / Spring 2027 intern interest form. The Intern tab on /apply.
 *
 * One array feeds everything: the left-column role list, the rank selects,
 * the role chips, and the brief strip. The `hours` and `withWhom` values are
 * placeholders; the board must confirm them per role before launch.
 */
export type InternRole = { id: string; title: string; chip: string; line: string; what: string; hours: string; withWhom: string };

export const internRoles: InternRole[] = [
  { id: 'outreach', title: 'Outreach Intern', chip: 'Outreach',
    line: 'Outreach emails, meeting notes, and the newsletter.',
    what: 'Support corporate and community outreach by drafting emails and helping coordinate partnerships and collaborations. Assist with meeting notes, internal documents, member communications, and newsletters.',
    hours: '3–4 hrs', withWhom: 'Secretary and the Outreach & PR lead' },
  { id: 'public-relations', title: 'Public Relations Intern', chip: 'Public Relations',
    line: 'Social posts, event graphics, and promo campaigns.',
    what: 'Help create social media content, event graphics, and promotional campaigns to increase chapter visibility and member engagement. Work with board members to promote upcoming events and maintain a consistent chapter image.',
    hours: '3–4 hrs', withWhom: 'Outreach & PR lead' },
  { id: 'academic-professional-development', title: 'Academic & Professional Development Intern', chip: 'Academic & Prof. Dev.',
    line: 'Workshops, study sessions, and speaker events.',
    what: 'Help plan technical workshops, study sessions, speaker events, and career development activities. Support the Academic & Professional Development team in identifying resources and opportunities that benefit members.',
    hours: '3–4 hrs', withWhom: 'Academic & Prof. Dev. lead' },
  { id: 'event-coordination', title: 'Event Coordination Intern', chip: 'Event Coordination',
    line: "Rooms, catering, setup, and next semester's calendar.",
    what: "Assist with event planning and logistics, including room reservations, catering, supplies, and event-day setup. Help develop next semester's event calendar and collect attendee feedback to improve future programming.",
    hours: '3–4 hrs', withWhom: 'Event Coordinator' },
  { id: 'treasury', title: 'Treasury Intern', chip: 'Treasury',
    line: 'Budgets, expense tracking, and SSF funding prep.',
    what: 'Assist with event budgets, expense tracking, and organizing financial records. Help research Student Services Fee (SSF) funding requirements and support the treasury team in preparing funding materials.',
    hours: '3–4 hrs', withWhom: 'Treasurer' },
];

export const internHours = ['1–2 hrs', '3–4 hrs', '5–6 hrs', '7+ hrs'];

const roleTitles = internRoles.map((r) => r.title);

/**
 * Intern application fields. The server validates against these and they map
 * payload keys to Airtable columns in the "Intern Applications" table.
 */
export const internFields: ApplyField[] = [
  { name: 'name', airtable: 'Name', label: 'Full name', type: 'text', placeholder: 'First and last name', required: true, max: 120, autocomplete: 'name' },
  { name: 'email', airtable: 'Email', label: 'UMN email', type: 'email', placeholder: 'x500@umn.edu', required: true, max: 200, autocomplete: 'email' },
  { name: 'year', airtable: 'Year', label: 'Year in school', type: 'chips-single', required: true, options: ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Grad'], max: 20 },
  { name: 'major', airtable: 'Major', label: 'Major or intended major', type: 'text', placeholder: 'e.g. Computer Science', required: true, max: 120 },
  { name: 'nationalMember', airtable: 'National Member', label: 'Are you part of the national ColorStack chapter?', type: 'chips-single', required: true, options: ['Yes', 'Not yet'], max: 20 },
  { name: 'choice1', airtable: '1st Choice', label: '1st choice', type: 'select', required: true, options: roleTitles, max: 60 },
  { name: 'choice2', airtable: '2nd Choice', label: '2nd choice', type: 'select', required: true, options: roleTitles, max: 60 },
  { name: 'choice3', airtable: '3rd Choice', label: '3rd choice', type: 'select', required: true, options: roleTitles, max: 60 },
  // No column of its own: the server writes the role as the first line of Pitch.
  { name: 'pitchRole', label: 'Which role do you want to tell us about?', type: 'chips-single', required: true, options: roleTitles, max: 60 },
  { name: 'pitch', airtable: 'Pitch', label: 'Why this role, and what would you bring?', type: 'textarea', placeholder: "What draws you to it, and what you'd bring.", required: true, max: 300 },
  { name: 'hours', airtable: 'Hours per Week', label: 'How many hours a week can you give?', type: 'chips-single', required: true, options: internHours, max: 20 },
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

/**
 * Columns on the Mailing List base's Signups table that only the join
 * endpoint fills (functions/api/join.ts). Option labels must match Airtable
 * exactly: writes use typecast: false.
 */
export const joinColumns = {
  /** Original signup time, ISO. Rows copied from Cloudflare keep their own. */
  signedUpAt: 'Signed Up At',
  /** Which page the form was on: one of `joinedFromOptions`. */
  joinedFrom: 'Joined From',
} as const;

export const joinedFromOptions = { joinPage: 'Join page', applyPage: 'Apply page' } as const;
export type JoinedFrom = (typeof joinedFromOptions)[keyof typeof joinedFromOptions];

/**
 * Airtable: two bases, one per form. Never point one form at the other's base.
 *   - Intern (and board) applications: base "ColorStack UMN, Spring 2027 Intern
 *     Applications" (appUtrmTSt0NB5GLf), table "Intern Applications". The base
 *     id comes from the AIRTABLE_BASE_ID secret; functions/api/apply.ts writes it.
 *   - Membership and mailing-list signups (the join form on /join-form and the
 *     Join tab of /apply): base "ColorStack UMN, Mailing List"
 *     (app3FyCuGtYPVRFE5), table "Signups" (tbl59icRiZet1b1CQ), set below.
 *     functions/api/join.ts and scripts/sync-signups.mjs write it; the
 *     AIRTABLE_JOIN_BASE_ID and AIRTABLE_JOIN_TABLE env vars override.
 * One personal access token (the AIRTABLE_API_KEY secret) has access to both.
 * Table overrides for the intern base: AIRTABLE_TABLE_BOARD / _INTERN.
 */
export const airtableDefaults = {
  tableBoard: 'Board Applications',
  tableIntern: 'Intern Applications',
  /** Mailing List base and its Signups table, by id so a rename in Airtable can't break writes. */
  joinBase: 'app3FyCuGtYPVRFE5',
  joinTable: 'tbl59icRiZet1b1CQ',
} as const;

export const applyHero = {
  eyebrow: 'ColorStack UMN · Applications',
  headline: 'Bring what you have.',
  body: 'One page, two ways in: become a member, or put your name on a board seat. Either way, there is a place here for you.',
  links: [
    { label: 'Become a member', href: '#apply-general' },
    { label: 'Board seats', href: '#board-apply' },
  ] as { label: string; href: string }[],
  caption: 'Applications are read by people, not screens.',
};

export const applyForm = {
  eyebrow: '01 / Become a member · About five minutes',
  title: 'Become a member.',
  body: 'Joining the list keeps you in the loop. This is the one that makes you a member. Short answers, honest words, there is no wrong one.',
  perks: ['Any major, any year, any background', 'Answers read by the board, not a filter', 'You will hear back either way'],
  submit: 'Become a member',
  submitting: 'Sending…',
  sign: 'we cannot wait to meet you!',
  error: "Something went wrong on our end. Try again, or email us and we'll take it from there.",
};

export const applySuccess = {
  eyebrow: 'Application · Submitted',
  headline: "That's a wrap.",
  noteEyebrow: 'Welcome in',
  title: 'Application received.',
  noteBody: "You're a member, no review needed. Ticked the box? Chapter Notes comes to your UMN email monthly.",
  /** Every row links to the chapter Instagram (ApplyForm), so keep them about Instagram. */
  rows: [
    { label: 'Next event', value: 'Posted on @colorstackumn', icon: 'party' as const },
  ],
  back: 'Back to ColorStack UMN',
  shareLabel: 'Share with a friend',
  shareHint: 'The link carries a small tag so we know you sent them.',
};

export const boardForm = {
  eyebrow: '02 / Board applications',
  title: 'Want to help run the chapter?',
  body: 'Members run the chapter. Tell us where you would sit, what you would bring, and one idea you have been sitting on. New here? Fill in 01 first, then come back to this one.',
  roles: [
    'President / VP: set the direction',
    'Treasurer / Secretary: budgets, notes, logistics',
    'Events: meetings, socials, workshops',
    'Outreach & PR: campus, Twin Cities, Instagram',
    'Academic & Prof. Dev.: recruiters, alumni, interview prep',
  ],
  submit: 'Submit application',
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

/**
 * The maroon privacy band at the foot of /apply. Every line must stay true to
 * the code: web/lib/tracking.ts (what the browser keeps and sends, the
 * ?notrack and Do Not Track switches), functions/api/track.ts (the
 * opened / started / sent events), and functions/api/apply.ts, join.ts and
 * _lib/airtable.ts (the note saved with a submission, no request headers
 * read). Change what the code collects, change this copy in the same commit.
 */
export const privacyNote = {
  scribble: 'a quick note on privacy',
  title: 'What we track, and what we never collect.',
  body: 'To learn which links and posts bring people here, we keep a short note on how you found this page. If you send a form, that note is saved with it.',
  noted: {
    label: 'What we note',
    items: [
      'The share tag or campaign on your link',
      'The site that sent you, by name only',
      'A random tag for this browser',
      'When you first arrived',
      'How far you got: opened, started, sent',
    ],
  },
  never: {
    label: 'What we never collect',
    items: ['Your IP address', 'Your device or browser details', 'Full web addresses'],
  },
  /**
   * The footnote under "What we never collect". Our code reads no request
   * headers, but the host still sees addresses to serve the page; say so.
   */
  host: 'Cloudflare, the site’s host, handles visitors’ IP addresses to deliver the site. Our code never reads or stores them.',
  /**
   * The opt-out control (components/apply/TrackingOptOut.tsx). The button
   * sets the same flag a ?notrack link sets, and adds ?notrack to the address
   * bar without reloading.
   */
  optOut: {
    label: 'Opt out',
    turnOff: 'Turn off tracking',
    off: 'Tracking is off in this browser',
    turnOn: 'Turn it back on',
    /** Shown instead of `off` when the browser's Do Not Track setting is what turns it off. */
    dnt: 'Tracking is off: your browser sends Do Not Track',
    note: 'Remembered in this browser. Do Not Track is always respected, and clearing site data resets it.',
  },
  /** Bottom right of the band. The chapter inbox comes from `contactEmail` in lib/nav.ts. */
  support: { label: 'Questions?', supportNote: 'for support' },
  supportEmail: 'admin@colorstackumn.org',
};

/**
 * The two-tab apply card (pen.dev redesign). Left column copy for each state,
 * the note headers, and the intern form's section and interaction strings.
 */

/** Left column while the Intern tab is active. */
export const internHero = {
  heading: ['Take a seat', 'at the table.'],
  body: 'Five intern roles for Spring 2027, one opening each. Work alongside the board to plan events, tell the chapter’s story, and keep things running.',
  listLabel: 'AVAILABLE INTERN POSITIONS',
  crossLabel: 'NOT LOOKING FOR A ROLE?',
  crossLink: 'Join the community instead',
  crossHint: 'Membership is always open. Five minutes, no deadline.',
  caption: 'Applications are read by people, not screens.',
};

/** Left column while the Join tab is active. */
export const joinHero = {
  heading: ['Join the', 'community.'],
  body: 'Any major, any year, any background. This is the one that makes you a member: five minutes, no interview, no deadline.',
  crossLabel: 'LOOKING FOR A ROLE?',
  crossLink: 'Apply for a Spring 2027 internship',
  crossHint: 'Five roles, one opening each. Rank your top three.',
  caption: 'Applications are read by people, not screens.',
};

/**
 * While INTERN_OPEN is false (the pen.dev frame "Intern Applications Closed").
 * Left column of the Intern tab: no role list, no cross-link; the note beside
 * it carries the subscribe form and the way over to membership.
 */
export const internClosedHero = {
  heading: ['Applications', 'are closed.'],
  body: 'Spring 2027 intern applications are closed. Subscribe to stay in the loop for future roles at ColorStack UMN.',
};

/**
 * The Intern tab's note while INTERN_OPEN is false. The form posts to the
 * Chapter Notes subscribe endpoint (content/newsletter.ts), the same
 * confirmed opt-in as /newsletter, so the promises here match that page.
 */
export const internClosed = {
  title: 'Be first in line next time.',
  description: 'Subscribe to Chapter Notes and you’ll hear first when new intern slots open, plus event invites, internship deadlines, and wins from members.',
  section: 'STAY IN THE LOOP',
  emailLabel: 'Email',
  caption: 'About once a month · Free · Unsubscribe anytime',
  perksLabel: 'What you get',
  perks: ['Word when new intern slots open', 'Event invites, before they hit Instagram', 'Internship & recruiting deadlines'],
  footHint: 'Rather join now? Membership is always open.',
  footLink: 'Join the community',
  stamp: { big: 'CLOSED', small: 'SPRING 2027' },
};

/** The Join tab's cross-link while INTERN_OPEN is false: it opens the Intern tab's subscribe note. */
export const joinHeroClosedCross = {
  crossLabel: 'LOOKING FOR A ROLE?',
  crossLink: 'Hear when intern roles reopen',
  crossHint: 'Spring 2027 applications are closed. Subscribers hear first.',
};

/** Left column after a successful intern submit. */
export const internSubmittedHero = {
  eyebrow: 'INTERN APPLICATION · RECEIVED',
  heading: ['You’re in', 'the running.'],
  body: 'Your application for a Spring 2027 internship is in. The board reads every one, and you’ll hear from us by email.',
  crossLabel: 'WHILE YOU WAIT',
  crossLink: 'Join the community',
  crossHint: 'Event invites, recruiting deadlines, and chapter news.',
};

/** Note header for the Intern tab. */
export const internForm = {
  term: 'SPRING 2027',
  title: 'Intern Interest Form',
  description: 'Help shape ColorStack UMN next semester. Five roles, one opening each: pick your top three, then tell us why in two sentences.',
  sections: { details: 'YOUR DETAILS', choices: 'YOUR TOP THREE CHOICES', about: 'ABOUT YOU' },
  choicesInstruction: 'Pick a different role for each. Once a role is chosen, it drops out of the other two lists.',
  pitchLabel: 'Which role do you want to tell us about?',
  pitchHelper: 'Starts on your 1st choice. Tap any role to switch.',
  pitchQuestion: 'Why this role, and what would you bring?',
  sentencesMax: '2 SENTENCES MAX',
  briefEmpty: 'Pick a role above to see what it involves: what you’d do, the hours, and who you’d work with.',
  rankPrefix: ['1ST', '2ND', '3RD'],
  rankAria: ['1st choice', '2nd choice', '3rd choice'],
  rankPlaceholder: ['Choose your 1st choice', 'Choose your 2nd choice', 'Choose your 3rd choice'],
  duplicateSuffix: ['your 1st', 'your 2nd', 'your 3rd'],
  rankTags: { 1: 'YOUR 1ST CHOICE', 2: 'YOUR 2ND CHOICE', 3: 'YOUR 3RD CHOICE' },
  requiredNote: 'Fields marked * are required.',
  submit: 'Submit application',
  sending: 'Sending your application…',
  sent: 'Application sent',
  error: "Something went wrong on our end. Try again, or email us and we'll take it from there.",
  errorAirtable: 'Or send it through Airtable',
  choiceError: 'Pick a different role for each choice.',
  pickOneError: 'Pick one.',
  requiredError: 'Required.',
  /**
   * The nudge under the national ColorStack question (`nationalMember` in
   * internFields). Informational only: either answer submits.
   */
  national: {
    /** The answer that shows the nudge. Must match one of the field's options. */
    nudgeOn: 'Not yet',
    hint: 'Not a national member yet? It’s free and takes a couple of minutes:',
    linkLabel: 'app.colorstack.io/apply',
    href: 'https://app.colorstack.io/apply',
  },
};

/** Note header for the Join tab. */
export const joinCardHeader = {
  term: 'ALWAYS OPEN',
  title: 'Tell us who you are.',
  description: 'Apply once and you’re a member, with event invites, internship and recruiting deadlines, and chapter news. Any major, any year.',
};

/** The confirmation shown in the Intern tab after a successful submit. */
export const internSuccess = {
  term: 'SPRING 2027',
  title: 'Application received.',
  description: 'Thanks for applying to be a ColorStack UMN intern for Spring 2027. Watch your UMN inbox for next steps.',
  yourTopThree: 'YOUR TOP THREE',
  next: 'WHAT HAPPENS NEXT',
  tags: ['1ST CHOICE', '2ND CHOICE', '3RD CHOICE'],
  nextSteps: [
    { title: 'Check your UMN inbox', body: 'Anything else from us will come to the same address.' },
    { title: 'The board reads every application', body: 'Current board members review each one alongside your top three.' },
    { title: 'We’ll be in touch about next steps', body: 'Everyone who applies hears back by email, either way.' },
  ],
  help: 'Questions? Message @colorstackumn.',
  back: 'Back to ColorStack UMN',
};

/**
 * The shared Airtable form view for the Intern Applications table. Shown only
 * in the intern form's error state as a fallback, per the pen.dev brief. Fill
 * this in once the form view exists in the base; empty hides the line.
 */
export const AIRTABLE_FORM_URL = 'https://airtable.com/appUtrmTSt0NB5GLf/pagHWkg4LonHUZjpH/form';

/** 01 / Membership section below the hero. */
export const joinSection = {
  eyebrow: '01 / MEMBERSHIP',
  title: 'Join the community.',
  body: 'Membership is always open. Any major, any year, any background. Five minutes, no interview, no deadline.',
  perks: ['Event invites, before they hit Instagram', 'Internship & recruiting deadlines', 'Chapter Notes, our monthly newsletter'],
  cta: 'Join the community',
  scribble: 'takes five minutes, tops',
  card: { kind: 'MEMBER CARD', name: 'your name here', major: 'any!', year: 'any!', joined: 'today', big: 'WELCOME IN', small: 'ALWAYS OPEN' },
};

/**
 * The FAQ's first question follows INTERN_OPEN: how many roles you can apply
 * for while applications are open, when they reopen while they are closed.
 * The closed answer's "box" is the Chapter Notes checkbox on the join form
 * (`newsletter` in applyFields), ticked by default.
 */
const firstQuestion = INTERN_OPEN
  ? { q: 'Can I apply for more than one role?', a: 'Yes. Rank your top three in the form, and we’ll consider you for each of them.' }
  : { q: 'When do applications open?', a: 'Soon. The next round is announced first in Chapter Notes, our monthly newsletter. Subscribe on the Intern application tab above, or join the community and keep the Chapter Notes box ticked.' };

/** 02 / Good questions FAQ below the hero. Answers 2 to 4 are drafts; confirm with the board. */
export const goodQuestions = {
  eyebrow: '02 / GOOD QUESTIONS',
  title: 'Before you apply.',
  scribble: 'ask us anything, really',
  faq: [
    firstQuestion,
    { q: 'Do I need prior experience?', a: 'No. Every role is built to be learned. Bring interest and a couple of hours a week, and the board will show you the rest.' },
    { q: 'What happens if I’m not picked?', a: 'Membership is always open, and events are for everyone. Many current leads started as members first, so come back next cycle.' },
    { q: 'I just want to be a member. Where do I go?', a: 'Switch to the Join the community tab on the form above. Five minutes, no interview, no deadline.' },
  ],
};
